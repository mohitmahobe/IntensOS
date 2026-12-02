import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Report } from '../models/index.js';
import { recordAuditLog } from '../services/auditService.js';
import * as reportService from '../services/reportService.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const generateReportSchema = z.object({
  type: z.enum([
    'sales',
    'monthly_revenue',
    'transactions',
    'failed_payments',
    'inventory',
    'product_comparison',
  ]),
  title: z.string().optional(),
  dateRange: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

router.get('/analytics', requirePermission('report:read'), async (req, res, next) => {
  try {
    const analytics = await reportService.getDashboardAnalytics(req.user!.workspaceId, {
      dateRange: typeof req.query.dateRange === 'string' ? req.query.dateRange : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    });
    res.json({ success: true, data: analytics });
  } catch (err) {
    next(err);
  }
});

router.get('/compare-months', requirePermission('report:read'), async (req, res, next) => {
  try {
    const monthA = typeof req.query.monthA === 'string' ? req.query.monthA : 'october_2026';
    const monthB = typeof req.query.monthB === 'string' ? req.query.monthB : 'november_2026';
    const data = await reportService.compareMonthlyRevenue(req.user!.workspaceId, monthA, monthB);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/', requirePermission('report:read'), async (req, res, next) => {
  try {
    const items = await Report.find({ workspaceId: req.user!.workspaceId })
      .select('-csvContent -rows')
      .sort({ generatedAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/generate',
  requirePermission('report:generate'),
  validateBody(generateReportSchema),
  async (req, res, next) => {
    try {
      const report = await reportService.generateReport(
        req.user!.workspaceId,
        { userId: req.user!.userId, name: req.user!.name },
        req.body
      );

      await recordAuditLog({
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        workspaceId: req.user!.workspaceId,
        actionId: 'report.generate',
        resourceType: 'report',
        resourceId: report.reportId,
        permissionDecision: 'ALLOWED',
        verificationStatus: 'verified',
      });

      res.status(201).json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', requirePermission('report:read'), async (req, res, next) => {
  try {
    const report = await Report.findOne({
      workspaceId: req.user!.workspaceId,
      reportId: String(req.params.id),
    }).lean();
    if (!report) {
      throw new NotFoundError('Report', String(req.params.id));
    }
    res.json({ success: true, data: report });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/export', requirePermission('report:export'), async (req, res, next) => {
  try {
    const { filename, csvContent, report } = await reportService.exportReportCsv(
      req.user!.workspaceId,
      String(req.params.id)
    );

    await recordAuditLog({
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      workspaceId: req.user!.workspaceId,
      actionId: 'report.export_csv',
      resourceType: 'report',
      resourceId: report.reportId,
      permissionDecision: 'ALLOWED',
      verificationStatus: 'verified',
      metadata: { filename },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (err) {
    next(err);
  }
});

export default router;
