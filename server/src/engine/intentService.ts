import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { listRegisteredActions } from './actionRegistry.js';
import { validateStructuredIntent, type StructuredIntent } from './intentSchema.js';

export interface InterpretOptions {
  command: string;
  previousIntent?: StructuredIntent | null;
  previousCommand?: string;
}

export interface LLMProvider {
  name: 'gemini';
  interpret(command: string, contextSummary?: string): Promise<unknown>;
}

class GeminiProvider implements LLMProvider {
  public readonly name = 'gemini' as const;

  async interpret(command: string, contextSummary?: string): Promise<unknown> {
    const actionsCatalog = listRegisteredActions()
      .map(
        (a) =>
          `- ${a.actionId} (${a.mode}, permission=${a.requiredPermission}, confirm=${a.requiresConfirmation}): ${a.description}`
      )
      .join('\n');

    const systemInstruction = `You are the IntentOS Intent Interpreter.
Convert the user's natural-language business command into a strict JSON workflow plan using ONLY the registered action IDs below.
NEVER invent database records, resource IDs, or unregistered action IDs.
If a request is ambiguous (e.g. "Generate a report" or "Export the report" without specifying sales, transactions, failed_payments, or inventory), set requiresClarification=true, actions=[], and provide clarificationQuestion + clarificationOptions.

Registered Actions:
${actionsCatalog}

Return strictly valid JSON matching:
{
  "intent": "string_snake_case",
  "confidence": 0.0_to_1.0,
  "entities": { "resource": "string", ... },
  "actions": [
    {
      "actionId": "registered.action_id",
      "title": "short step title",
      "description": "step description",
      "parameters": {},
      "dependsOn": []
    }
  ],
  "requiresConfirmation": boolean,
  "requiresClarification": boolean,
  "clarificationQuestion": string | null,
  "clarificationOptions": string[],
  "reasoning": "brief explanation"
}`;

    const userPrompt = contextSummary
      ? `Previous context: ${contextSummary}\nCurrent user command: ${command}`
      : `User command: ${command}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`Gemini API returned HTTP ${response.status}`);
      }

      const json = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('Gemini API returned empty content');
      }
      return JSON.parse(text);
    } finally {
      clearTimeout(timer);
    }
  }
}

function extractDateRange(lower: string): string | undefined {
  if (lower.includes('yesterday')) return 'yesterday';
  if (lower.includes('today')) return 'today';
  if (lower.includes('last week') || lower.includes('past week') || lower.includes('last 7 days')) {
    return 'last_week';
  }
  if (lower.includes('this week')) return 'this_week';
  if (lower.includes('this month')) return 'this_month';
  if (lower.includes('previous month') || lower.includes('last month')) return 'previous_month';
  if (lower.includes('last 30 days')) return 'last_30_days';
  if (lower.includes('november')) return 'november_2026';
  if (lower.includes('october')) return 'october_2026';
  if (lower.includes('december')) return 'december_2026';
  if (lower.includes('september')) return 'september_2026';
  if (lower.includes('august')) return 'august_2026';
  return undefined;
}

function extractNumberWordOrDigit(lower: string, fallback = 3): number {
  const numMatch = lower.match(/\b(\d+)\b/);
  if (numMatch) return Number(numMatch[1]);
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  for (const [w, n] of Object.entries(words)) {
    if (new RegExp(`\\b${w}\\b`).test(lower)) return n;
  }
  return fallback;
}

function extractProductId(text: string): string | undefined {
  const match = text.match(/\b(P-\d+)\b/i);
  return match ? match[1].toUpperCase() : undefined;
}

function extractTransactionId(text: string): string | undefined {
  const match = text.match(/\b(TXN-[A-Z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : undefined;
}

export function deterministicInterpret(
  command: string,
  previousIntent?: StructuredIntent | null
): StructuredIntent {
  const trimmed = command.trim();
  const lower = trimmed.toLowerCase();

  // 0. Context-aware follow-up refinement (e.g., "Only from yesterday", "Export as CSV", "From last week")
  if (
    previousIntent &&
    !previousIntent.requiresClarification &&
    previousIntent.actions.length > 0 &&
    trimmed.length < 60
  ) {
    const followUpDate = extractDateRange(lower);
    const isShortFilter =
      /^(only|just|filter|from|for|limit|export|also|and)\b/i.test(lower) ||
      (followUpDate && lower.split(/\s+/).length <= 5);

    if (isShortFilter && followUpDate) {
      const updatedActions = previousIntent.actions.map((a) => ({
        ...a,
        parameters: { ...a.parameters, dateRange: followUpDate },
      }));
      return validateStructuredIntent(
        {
          ...previousIntent,
          intent: `${previousIntent.intent}_refined`,
          entities: { ...previousIntent.entities, dateRange: followUpDate },
          actions: updatedActions,
          reasoning: `Refined previous intent '${previousIntent.intent}' with dateRange='${followUpDate}'.`,
        },
        'deterministic'
      );
    }

    if (/^(also\s+)?export(\s+as|\s+to)?\s+csv/i.test(lower) || lower === 'csv') {
      const lastIdx = previousIntent.actions.length - 1;
      const reportType =
        (previousIntent.entities.reportType as string) ||
        (previousIntent.entities.status === 'failed' ? 'failed_payments' : 'transactions');
      const updatedActions = [
        ...previousIntent.actions,
        {
          actionId: 'report.export_csv',
          title: 'Export filtered results as CSV',
          description: 'Generate downloadable CSV export from the prior query.',
          parameters: {
            type: reportType,
            dateRange: previousIntent.entities.dateRange,
          },
          dependsOn: [lastIdx],
        },
      ];
      return validateStructuredIntent(
        {
          ...previousIntent,
          intent: `${previousIntent.intent}_and_export`,
          entities: { ...previousIntent.entities, exportFormat: 'csv' },
          actions: updatedActions,
          reasoning: 'Appended CSV export step using context from previous workflow.',
        },
        'deterministic'
      );
    }
  }

  const dateRange = extractDateRange(lower);
  const productId = extractProductId(trimmed);
  const txnId = extractTransactionId(trimmed);
  const wantsCsv = lower.includes('csv') || lower.includes('export');

  // 1. Ambiguous report/export detection (Demo 4)
  const isReportOrExport =
    lower.includes('report') || lower.includes('export') || lower.includes('prepare');
  const specifiesDataset =
    lower.includes('sales') ||
    lower.includes('revenue') ||
    lower.includes('transaction') ||
    lower.includes('payment') ||
    lower.includes('failed') ||
    lower.includes('inventory') ||
    lower.includes('stock') ||
    lower.includes('product') ||
    lower.includes('october') ||
    lower.includes('november');

  if (isReportOrExport && !specifiesDataset) {
    return validateStructuredIntent(
      {
        intent: 'clarification_needed_report_type',
        confidence: 0.45,
        entities: { resource: 'reports', dateRange, exportFormat: wantsCsv ? 'csv' : undefined },
        actions: [],
        requiresConfirmation: false,
        requiresClarification: true,
        clarificationQuestion:
          'Which report would you like to generate or export: sales, failed payments, transactions, or inventory?',
        clarificationOptions: [
          'Generate a sales report for November 2026',
          'Find failed payments from last week and export as CSV',
          'Find low-stock products and generate an inventory report',
          'Generate a transaction summary report for this month',
        ],
        reasoning: 'User requested a report/export without specifying the target dataset.',
      },
      'deterministic'
    );
  }

  // 2. Inventory mutation (Demo 2 & Demo 5)
  if (
    (lower.includes('update') || lower.includes('set') || lower.includes('change')) &&
    (lower.includes('inventory') || lower.includes('stock'))
  ) {
    const stockNumbers = [...trimmed.matchAll(/\bto\s+(\d+)\b/gi)];
    const fallbackNums = [...trimmed.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]));
    const newStock =
      stockNumbers.length > 0
        ? Number(stockNumbers[stockNumbers.length - 1][1])
        : fallbackNums.length > 1
          ? fallbackNums[fallbackNums.length - 1]
          : undefined;

    if (!productId || newStock === undefined) {
      return validateStructuredIntent(
        {
          intent: 'clarification_needed_inventory_update',
          confidence: 0.5,
          entities: { resource: 'products', productId, newStock },
          actions: [],
          requiresConfirmation: false,
          requiresClarification: true,
          clarificationQuestion:
            'Please specify both the product ID (e.g. P-101) and the target stock quantity (e.g. 50).',
          clarificationOptions: [
            'Update the inventory of product P-101 to 50',
            'Update product P-103 inventory to 25',
          ],
          reasoning: 'Missing productId or target stock quantity for inventory update.',
        },
        'deterministic'
      );
    }

    return validateStructuredIntent(
      {
        intent: 'product_inventory_update',
        confidence: 0.96,
        entities: { resource: 'products', productId, newStock },
        actions: [
          {
            actionId: 'product.get',
            title: `Inspect current state of ${productId}`,
            description: `Fetch current stock and status of ${productId} before mutation.`,
            parameters: { productId },
            dependsOn: [],
          },
          {
            actionId: 'product.update_inventory',
            title: `Update ${productId} stock to ${newStock}`,
            description: `Update inventory stock for ${productId} to ${newStock} units and verify persisted state.`,
            parameters: { productId, stock: newStock },
            dependsOn: [0],
          },
        ],
        requiresConfirmation: true,
        requiresClarification: false,
        reasoning: 'Sensitive inventory mutation requires permission validation, user confirmation, and state verification.',
      },
      'deterministic'
    );
  }

  // 3. Specific transaction inspection / failure diagnosis (Demo 3 + TXN-1004)
  if (txnId) {
    if (lower.includes('retry')) {
      return validateStructuredIntent(
        {
          intent: 'transaction_retry_single',
          confidence: 0.95,
          entities: { resource: 'transactions', transactionId: txnId },
          actions: [
            {
              actionId: 'transaction.get',
              title: `Inspect ${txnId}`,
              description: `Check current status and retry eligibility for ${txnId}.`,
              parameters: { transactionId: txnId },
              dependsOn: [],
            },
            {
              actionId: 'transaction.retry_simulated',
              title: `Retry simulated payment ${txnId}`,
              description: `Execute simulated gateway retry for ${txnId} and verify status.`,
              parameters: { transactionId: txnId },
              dependsOn: [0],
            },
          ],
          requiresConfirmation: true,
          requiresClarification: false,
          reasoning: `Single transaction simulated retry requested for ${txnId}.`,
        },
        'deterministic'
      );
    }

    const actionId =
      lower.includes('why') || lower.includes('fail') || lower.includes('reason')
        ? 'transaction.get_failure_reason'
        : 'transaction.get';

    return validateStructuredIntent(
      {
        intent: 'transaction_lookup',
        confidence: 0.97,
        entities: { resource: 'transactions', transactionId: txnId },
        actions: [
          {
            actionId,
            title: `Inspect transaction ${txnId}`,
            description: `Retrieve transaction record and failure diagnostics for ${txnId}.`,
            parameters: { transactionId: txnId },
            dependsOn: [],
          },
        ],
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: `Identified explicit transaction ID ${txnId}.`,
      },
      'deterministic'
    );
  }

  // 4. Retry eligible failed payments from period
  if (lower.includes('retry') && (lower.includes('payment') || lower.includes('transaction') || lower.includes('failed'))) {
    const range = dateRange ?? 'last_week';
    return validateStructuredIntent(
      {
        intent: 'transaction_batch_retry',
        confidence: 0.93,
        entities: { resource: 'transactions', status: 'failed', dateRange: range },
        actions: [
          {
            actionId: 'transaction.list',
            title: 'Fetch failed transactions',
            description: `Find failed transactions from ${range}.`,
            parameters: { status: 'failed', dateRange: range },
            dependsOn: [],
          },
          {
            actionId: 'transaction.batch_retry_simulated',
            title: 'Retry eligible simulated payments',
            description: `Retry eligible failed transactions from ${range} and verify persisted statuses.`,
            parameters: { dateRange: range, limit: 10 },
            dependsOn: [0],
          },
        ],
        requiresConfirmation: true,
        requiresClarification: false,
        reasoning: 'Batch payment retry modifies transaction records and requires confirmation.',
      },
      'deterministic'
    );
  }

  // 5. Combined failed payments analysis + optional CSV export (Demo 1)
  if (
    lower.includes('failed') ||
    lower.includes('failure') ||
    lower.includes('why payment')
  ) {
    const actions: Array<{
      actionId: string;
      title: string;
      description: string;
      parameters: Record<string, unknown>;
      dependsOn: number[];
    }> = [
      {
        actionId: 'transaction.list',
        title: 'Fetch failed transactions',
        description: `Query failed transactions${dateRange ? ` for ${dateRange}` : ''}.`,
        parameters: {
          status: 'failed',
          ...(dateRange ? { dateRange } : {}),
          sortBy: lower.includes('biggest') || lower.includes('largest') ? 'amount' : 'createdAt',
          sortOrder: 'desc',
          limit: lower.includes('biggest') ? extractNumberWordOrDigit(lower, 3) : 50,
        },
        dependsOn: [],
      },
    ];

    if (
      lower.includes('reason') ||
      lower.includes('common') ||
      lower.includes('group') ||
      lower.includes('explain') ||
      lower.includes('analyze')
    ) {
      actions.push({
        actionId: 'transaction.analyze_failures',
        title: 'Group & identify common failure reasons',
        description: 'Aggregate failed payments by failure reason and compute statistics.',
        parameters: { ...(dateRange ? { dateRange } : {}) },
        dependsOn: [],
      });
    }

    if (wantsCsv || lower.includes('report')) {
      const prevDeps = actions.map((_, idx) => idx);
      actions.push({
        actionId: 'report.generate',
        title: 'Generate failed payments report',
        description: 'Build structured failed-payments report from filtered database records.',
        parameters: {
          type: 'failed_payments',
          ...(dateRange ? { dateRange } : {}),
        },
        dependsOn: prevDeps,
      });

      if (wantsCsv) {
        actions.push({
          actionId: 'report.export_csv',
          title: 'Export failed payments CSV',
          description: 'Export the generated failed-payments report as a downloadable CSV.',
          parameters: {
            type: 'failed_payments',
            ...(dateRange ? { dateRange } : {}),
            source: 'previous_action_result',
          },
          dependsOn: [actions.length - 1],
        });
      }
    }

    return validateStructuredIntent(
      {
        intent: wantsCsv ? 'transaction_analysis_and_export' : 'failed_payment_analysis',
        confidence: 0.96,
        entities: {
          resource: 'transactions',
          status: 'failed',
          dateRange: dateRange ?? 'all_time',
          exportFormat: wantsCsv ? 'csv' : undefined,
        },
        actions,
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: 'Constructed multi-step workflow for failed transaction retrieval, failure aggregation, and optional CSV export.',
      },
      'deterministic'
    );
  }

  // 6. Monthly revenue comparison (e.g. "Compare October and November revenue")
  if (lower.includes('compare') && (lower.includes('revenue') || lower.includes('october') || lower.includes('november') || lower.includes('month'))) {
    const monthA = lower.includes('october') ? 'october_2026' : 'previous_month';
    const monthB = lower.includes('november') ? 'november_2026' : 'this_month';
    return validateStructuredIntent(
      {
        intent: 'monthly_revenue_comparison',
        confidence: 0.95,
        entities: { resource: 'reports', monthA, monthB },
        actions: [
          {
            actionId: 'report.revenue_comparison',
            title: `Compare ${monthA} vs ${monthB} revenue`,
            description: 'Aggregate monthly revenue, transaction count, and percentage growth.',
            parameters: { monthA, monthB },
            dependsOn: [],
          },
          ...(wantsCsv || lower.includes('report')
            ? [
                {
                  actionId: 'report.generate',
                  title: 'Persist monthly revenue report',
                  description: 'Save monthly revenue comparison report for download.',
                  parameters: { type: 'monthly_revenue' },
                  dependsOn: [0],
                },
              ]
            : []),
        ],
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: `Comparing monthly revenue across ${monthA} and ${monthB}.`,
      },
      'deterministic'
    );
  }

  // 7. Sales / revenue report
  if (lower.includes('sales') || (lower.includes('revenue') && (lower.includes('report') || lower.includes('prepare')))) {
    const actions: Array<{
      actionId: string;
      title: string;
      description: string;
      parameters: Record<string, unknown>;
      dependsOn: number[];
    }> = [
      {
        actionId: 'report.sales_summary',
        title: 'Calculate sales & revenue KPIs',
        description: `Aggregate total sales, average transaction value, and growth${dateRange ? ` for ${dateRange}` : ''}.`,
        parameters: { ...(dateRange ? { dateRange } : {}) },
        dependsOn: [],
      },
      {
        actionId: 'report.generate',
        title: 'Generate sales report',
        description: 'Build and store structured sales report.',
        parameters: {
          type: 'sales',
          ...(dateRange ? { dateRange } : {}),
        },
        dependsOn: [0],
      },
    ];
    if (wantsCsv) {
      actions.push({
        actionId: 'report.export_csv',
        title: 'Export sales report CSV',
        description: 'Produce downloadable CSV for the sales report.',
        parameters: { type: 'sales', ...(dateRange ? { dateRange } : {}) },
        dependsOn: [1],
      });
    }
    return validateStructuredIntent(
      {
        intent: 'sales_report_generation',
        confidence: 0.94,
        entities: { resource: 'reports', reportType: 'sales', dateRange },
        actions,
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: 'Constructed sales summary and report generation workflow.',
      },
      'deterministic'
    );
  }

  // 8. Low-stock products (+ optional inventory report)
  if (
    lower.includes('low stock') ||
    lower.includes('low-stock') ||
    lower.includes('stock below') ||
    lower.includes('below ') ||
    (lower.includes('inventory') && lower.includes('report'))
  ) {
    const threshold = extractNumberWordOrDigit(lower, 20);
    const actions: Array<{
      actionId: string;
      title: string;
      description: string;
      parameters: Record<string, unknown>;
      dependsOn: number[];
    }> = [
      {
        actionId: 'product.get_low_stock',
        title: `Find products with stock < ${threshold}`,
        description: `Query inventory for items below ${threshold} units.`,
        parameters: { threshold },
        dependsOn: [],
      },
    ];
    if (lower.includes('report') || lower.includes('manager') || wantsCsv) {
      actions.push({
        actionId: 'report.generate',
        title: 'Generate inventory report',
        description: 'Create structured inventory & reorder status report.',
        parameters: { type: 'inventory' },
        dependsOn: [0],
      });
      if (wantsCsv) {
        actions.push({
          actionId: 'report.export_csv',
          title: 'Export inventory CSV',
          description: 'Generate downloadable CSV for inventory status.',
          parameters: { type: 'inventory' },
          dependsOn: [1],
        });
      }
    }
    return validateStructuredIntent(
      {
        intent: 'low_stock_inventory_workflow',
        confidence: 0.95,
        entities: { resource: 'products', maxStock: threshold },
        actions,
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: `Identified low-stock threshold ${threshold} and inventory reporting intent.`,
      },
      'deterministic'
    );
  }

  // 9. Product comparison / highest-rated / highest-revenue products
  if (
    lower.includes('compare') ||
    lower.includes('highest-rated') ||
    lower.includes('highest rated') ||
    lower.includes('top ') ||
    lower.includes('highest revenue')
  ) {
    const limit = extractNumberWordOrDigit(lower, 3);
    const sortBy = lower.includes('revenue')
      ? 'revenue'
      : lower.includes('price')
        ? 'price'
        : lower.includes('stock')
          ? 'stock'
          : 'rating';

    const productIds = [...trimmed.matchAll(/\b(P-\d+)\b/gi)].map((m) => m[1].toUpperCase());

    const actions: Array<{
      actionId: string;
      title: string;
      description: string;
      parameters: Record<string, unknown>;
      dependsOn: number[];
    }> = [
      {
        actionId: 'product.compare',
        title: `Compare top ${productIds.length > 0 ? productIds.length : limit} products by ${sortBy}`,
        description: `Evaluate price, rating, stock availability, and revenue across products.`,
        parameters: {
          ...(productIds.length > 0 ? { productIds } : {}),
          sortBy,
          limit: productIds.length > 0 ? productIds.length : limit,
        },
        dependsOn: [],
      },
    ];

    if (lower.includes('report') || wantsCsv) {
      actions.push({
        actionId: 'report.generate',
        title: 'Generate product comparison report',
        description: 'Save comparison dataset as a structured report.',
        parameters: { type: 'product_comparison' },
        dependsOn: [0],
      });
    }

    return validateStructuredIntent(
      {
        intent: 'product_comparison',
        confidence: 0.95,
        entities: { resource: 'products', sortBy, limit, productIds },
        actions,
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: `Product comparison sorted by ${sortBy} (limit=${limit}).`,
      },
      'deterministic'
    );
  }

  // 10. Single product lookup
  if (productId) {
    return validateStructuredIntent(
      {
        intent: 'product_lookup',
        confidence: 0.95,
        entities: { resource: 'products', productId },
        actions: [
          {
            actionId: 'product.get',
            title: `Fetch product ${productId}`,
            description: `Retrieve full specifications and stock for ${productId}.`,
            parameters: { productId },
            dependsOn: [],
          },
        ],
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: `Identified product ID ${productId}.`,
      },
      'deterministic'
    );
  }

  // 11. General transaction list/report
  if (lower.includes('transaction') || lower.includes('payment')) {
    const status = lower.includes('succeed')
      ? 'succeeded'
      : lower.includes('pending')
        ? 'pending'
        : lower.includes('refund')
          ? 'refunded'
          : undefined;
    const actions: Array<{
      actionId: string;
      title: string;
      description: string;
      parameters: Record<string, unknown>;
      dependsOn: number[];
    }> = [
      {
        actionId: 'transaction.list',
        title: 'List transactions',
        description: `Query transactions${dateRange ? ` for ${dateRange}` : ''}.`,
        parameters: {
          ...(status ? { status } : {}),
          ...(dateRange ? { dateRange } : {}),
          limit: 25,
        },
        dependsOn: [],
      },
    ];
    if (lower.includes('report') || wantsCsv) {
      actions.push({
        actionId: 'report.generate',
        title: 'Generate transactions report',
        description: 'Build structured transaction report.',
        parameters: { type: 'transactions', ...(dateRange ? { dateRange } : {}) },
        dependsOn: [0],
      });
      if (wantsCsv) {
        actions.push({
          actionId: 'report.export_csv',
          title: 'Export transactions CSV',
          description: 'Export transaction dataset to CSV.',
          parameters: { type: 'transactions', ...(dateRange ? { dateRange } : {}) },
          dependsOn: [1],
        });
      }
    }
    return validateStructuredIntent(
      {
        intent: 'transaction_query',
        confidence: 0.88,
        entities: { resource: 'transactions', status, dateRange },
        actions,
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: 'General transaction query.',
      },
      'deterministic'
    );
  }

  // 12. General product listing or search
  if (lower.includes('product') || lower.includes('catalog') || lower.includes('stock')) {
    return validateStructuredIntent(
      {
        intent: 'product_list',
        confidence: 0.85,
        entities: { resource: 'products' },
        actions: [
          {
            actionId: 'product.list',
            title: 'List catalog products',
            description: 'Fetch products with pricing, stock availability, and ratings.',
            parameters: { limit: 20 },
            dependsOn: [],
          },
        ],
        requiresConfirmation: false,
        requiresClarification: false,
        reasoning: 'Catalog product listing.',
      },
      'deterministic'
    );
  }

  // 13. Fallback clarification for vague/unrecognized requests
  return validateStructuredIntent(
    {
      intent: 'clarification_needed_general',
      confidence: 0.3,
      entities: {},
      actions: [],
      requiresConfirmation: false,
      requiresClarification: true,
      clarificationQuestion:
        'I want to make sure I build the exact workflow you need. Which business area should this command target?',
      clarificationOptions: [
        'Find failed payments from last week, identify the most common failure reason, and export the results as CSV.',
        'Compare the three highest-rated products.',
        'Find products with stock below 20 units.',
        'Generate a sales report for November 2026.',
      ],
      reasoning: 'Request was too ambiguous to map safely to a specific IntentOS workflow.',
    },
    'deterministic'
  );
}

export async function interpretCommand(options: InterpretOptions): Promise<StructuredIntent> {
  const { command, previousIntent, previousCommand } = options;

  if (env.AI_PROVIDER === 'gemini' && env.GEMINI_API_KEY.trim().length > 0) {
    try {
      const provider = new GeminiProvider();
      const contextSummary = previousIntent
        ? `Previous command: "${previousCommand ?? ''}" -> intent=${previousIntent.intent}, entities=${JSON.stringify(previousIntent.entities)}`
        : undefined;
      const raw = await provider.interpret(command, contextSummary);
      return validateStructuredIntent(raw, 'gemini');
    } catch (error) {
      logger.warn('Gemini interpretation failed or produced invalid schema; using deterministic parser', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return deterministicInterpret(command, previousIntent);
}
