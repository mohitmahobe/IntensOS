export interface ResolvedDateRange {
  label: string;
  start?: Date;
  end?: Date;
}

export function resolveDateRange(
  dateRange?: string,
  startDate?: string,
  endDate?: string
): ResolvedDateRange {
  if (startDate || endDate) {
    return {
      label: `${startDate ?? 'start'} to ${endDate ?? 'now'}`,
      start: startDate ? new Date(startDate) : undefined,
      end: endDate ? new Date(endDate) : undefined,
    };
  }

  if (!dateRange || dateRange === 'all') {
    return { label: 'all_time' };
  }

  const normalized = dateRange.toLowerCase().trim().replace(/\s+/g, '_');
  const now = new Date();

  if (normalized === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { label: 'today', start, end: now };
  }

  if (normalized === 'yesterday') {
    const start = new Date(now);
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setHours(23, 59, 59, 999);
    return { label: 'yesterday', start, end };
  }

  if (normalized === 'last_week' || normalized === 'past_week' || normalized === 'last_7_days') {
    const start = new Date(now);
    start.setDate(start.getDate() - 7);
    start.setHours(0, 0, 0, 0);
    return { label: 'last_week', start, end: now };
  }

  if (normalized === 'this_week') {
    const start = new Date(now);
    start.setDate(start.getDate() - start.getDay());
    start.setHours(0, 0, 0, 0);
    return { label: 'this_week', start, end: now };
  }

  if (normalized === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { label: 'this_month', start, end: now };
  }

  if (normalized === 'last_month' || normalized === 'previous_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { label: 'previous_month', start, end };
  }

  if (normalized === 'last_30_days') {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    start.setHours(0, 0, 0, 0);
    return { label: 'last_30_days', start, end: now };
  }

  // Named months in 2026 (e.g., october_2026, november_2026, october, november)
  const months: Record<string, number> = {
    january: 0,
    february: 1,
    march: 2,
    april: 3,
    may: 4,
    june: 5,
    july: 6,
    august: 7,
    september: 8,
    october: 9,
    november: 10,
    december: 11,
  };

  for (const [name, monthIdx] of Object.entries(months)) {
    if (normalized.includes(name)) {
      const yearMatch = normalized.match(/20\d{2}/);
      const year = yearMatch ? Number(yearMatch[0]) : 2026;
      const start = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0));
      const end = new Date(Date.UTC(year, monthIdx + 1, 0, 23, 59, 59, 999));
      return { label: `${name}_${year}`, start, end };
    }
  }

  return { label: normalized };
}
