export function messagePreview(
  text: string,
  opts: { hasAttachment?: boolean; hasEntity?: boolean } = {}
) {
  if (text) return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  if (opts.hasAttachment) return "Sent an attachment";
  if (opts.hasEntity) return "Shared an item";
  return "New message";
}