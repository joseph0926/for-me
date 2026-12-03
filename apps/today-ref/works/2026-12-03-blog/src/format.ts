import { today } from "./data";

const DAY = 24 * 60 * 60 * 1000;

export function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${y}.${m}.${d}`;
}

export function monthLabel(iso: string) {
  const [y, m] = iso.split("-");
  return `${y}년 ${Number(m)}월`;
}

// "3일 전", "2주 전", "4달 전"처럼 r1의 '몇 달 전' 한 줄에 쓴다
export function ago(iso: string) {
  const days = Math.round((Date.parse(today) - Date.parse(iso)) / DAY);
  if (days <= 0) return "오늘";
  if (days < 7) return `${days}일 전`;
  if (days < 31) return `${Math.floor(days / 7)}주 전`;
  if (days < 365) return `${Math.floor(days / 30)}달 전`;
  return `${Math.floor(days / 365)}년 전`;
}
