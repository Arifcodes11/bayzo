export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: amount % 1 === 0 ? 0 : 2 })}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function statusClass(status: string): string {
  return `status-pill status-${status.toLowerCase().replace(/\s+/g, '_')}`;
}

export function statusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}
