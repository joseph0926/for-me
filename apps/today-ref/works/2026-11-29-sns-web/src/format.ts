export function compactCount(value: number): string {
  if (value < 1000) return String(value);
  if (value < 10000) return `${trim(value / 1000)}천`;
  return `${trim(value / 10000)}만`;
}

function trim(value: number): string {
  return value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
}

export function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일`;
  const date = new Date(at);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function fullTime(at: number): string {
  const date = new Date(at);
  const hours = date.getHours();
  const half = hours < 12 ? "오전" : "오후";
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${half} ${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
}
