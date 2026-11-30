import "server-only";

type UserSocketEvent =
  | "chat:new-message"
  | "chat:read"
  | "chat:context-changed"
  | "group:new-message"
  | "group:read"
  | "notification:new"
  | "plan:member-updated";

export async function emitToUser(userId: string, event: UserSocketEvent, payload: unknown): Promise<void> {
  const serviceUrl = process.env.SOCKET_SERVER_INTERNAL_URL;
  const internalSecret = process.env.SOCKET_INTERNAL_SECRET;
  if (!serviceUrl || !internalSecret) {
    throw new Error("SOCKET_SERVER_INTERNAL_URL and SOCKET_INTERNAL_SECRET must be configured.");
  }

  const response = await fetch(new URL("/internal/events/user", serviceUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${internalSecret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userId, event, payload }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Socket service rejected ${event} for user ${userId} with status ${response.status}.`);
  }
}