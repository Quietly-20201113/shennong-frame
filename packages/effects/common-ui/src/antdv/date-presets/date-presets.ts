export interface ShennongDatePreset {
  key:
    | 'current-month'
    | 'last-30-days'
    | 'last-7-days'
    | 'previous-month'
    | 'today'
    | 'yesterday';
  label: string;
  value: [Date, Date];
}

function startOfDay(value: Date) {
  return new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
    0,
    0,
    0,
    0,
  );
}

function endOfDay(value: Date) {
  return new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
    23,
    59,
    59,
    999,
  );
}

function addDays(value: Date, days: number) {
  const result = new Date(value);
  result.setDate(result.getDate() + days);
  return result;
}

export function createShennongDatePresets(
  now = new Date(),
): ShennongDatePreset[] {
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonthEnd = endOfDay(
    new Date(now.getFullYear(), now.getMonth(), 0),
  );

  return [
    { key: 'today', label: '今天', value: [todayStart, todayEnd] },
    {
      key: 'yesterday',
      label: '昨天',
      value: [startOfDay(addDays(now, -1)), endOfDay(addDays(now, -1))],
    },
    {
      key: 'last-7-days',
      label: '近七天',
      value: [startOfDay(addDays(now, -6)), todayEnd],
    },
    {
      key: 'last-30-days',
      label: '近三十天',
      value: [startOfDay(addDays(now, -29)), todayEnd],
    },
    {
      key: 'current-month',
      label: '本月',
      value: [currentMonthStart, todayEnd],
    },
    {
      key: 'previous-month',
      label: '上月',
      value: [previousMonthStart, previousMonthEnd],
    },
  ];
}
