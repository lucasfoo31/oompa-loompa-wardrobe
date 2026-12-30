const two = (n: number) => String(n).padStart(2, '0')

/** Today as YYYY-MM-DD in the phone's own time zone. */
export const todayLocal = (now = new Date()) => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
