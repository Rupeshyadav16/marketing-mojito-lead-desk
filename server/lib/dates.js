const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Returns the UTC boundaries of a calendar day in India.
export function istDayWindow(now = new Date(), daysAgo = 0) {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);

  const todayMidnight = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate(),
  );

  const targetMidnight = todayMidnight - daysAgo * DAY_MS;

  return {
    ymd: new Date(targetMidnight).toISOString().slice(0, 10),
    start: new Date(targetMidnight - IST_OFFSET_MS),
    end: new Date(targetMidnight + DAY_MS - IST_OFFSET_MS),
  };
}