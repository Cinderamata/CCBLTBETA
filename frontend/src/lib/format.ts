/**
 * Format helpers.
 * IMPORTANT: priceAmount disimpan sebagai bilangan bulat (rupiah), bukan string "Rp 50.000".
 * Format hanya dibuat di sisi presentasi.
 */

export function formatIDR(amount: number, currency = "IDR"): string {
  if (!Number.isFinite(amount) || amount <= 0) return "Gratis";
  const formatted = new Intl.NumberFormat("id-ID").format(Math.round(amount));
  return currency === "IDR" ? `Rp ${formatted}` : `${formatted} ${currency}`;
}

const MONTH_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];
const DAY_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const DAY_ID_LONG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatDateID(iso: string): { day: string; date: string; time: string; full: string } {
  const d = new Date(iso);
  const day = DAY_ID[d.getDay()];
  const dayLong = DAY_ID_LONG[d.getDay()];
  const date = `${d.getDate()} ${MONTH_ID[d.getMonth()]}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const full = `${dayLong}, ${d.getDate()} ${MONTH_ID[d.getMonth()]} \u2022 ${time}`;
  return { day, date, time, full };
}

export function relativeWhen(iso: string): string {
  const t = new Date(iso).getTime();
  const now = Date.now();
  const diffMin = Math.round((t - now) / 60000);
  if (diffMin < -60 * 24) return "sudah lewat";
  if (diffMin < 0) return "sedang berlangsung";
  if (diffMin < 60) return `${diffMin} menit lagi`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lagi`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay === 1) return "besok";
  if (diffDay < 7) return `${diffDay} hari lagi`;
  return formatDateID(iso).full;
}

export function paymentLabel(t: "FREE" | "PAY_UPFRONT" | "PAY_AT_EVENT"): string {
  if (t === "FREE") return "Gratis";
  if (t === "PAY_UPFRONT") return "Bayar di muka";
  return "Bayar di tempat";
}

export function energyLabel(e: "quiet" | "chill" | "social" | null | undefined): string {
  if (e === "quiet") return "Tenang";
  if (e === "chill") return "Santai";
  if (e === "social") return "Ramai";
  return "";
}
