"use client";

import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;
const planRoomUsers = new Map<string, number>();

let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/auth/refresh", { method: "POST" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function fetchSocketToken(): Promise<string | null> {
  let res = await fetch("/api/socket-token", { cache: "no-store" });
  if (res.status === 401) {
    if (!(await refreshSession())) return null;
    res = await fetch("/api/socket-token", { cache: "no-store" });
  }
  if (!res.ok) return null;
  return (await res.json()).token;
}

export function getSocket(): Socket {
  if (!socket) {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL;
    if (!socketUrl) {
      throw new Error("NEXT_PUBLIC_SOCKET_URL must be configured to connect to the socket service.");
    }

    socket = io(socketUrl, {
      path: "/socket.io",
      auth: (cb) => {
        fetchSocketToken()
          .then((token) => cb({ token }))
          .catch(() => cb({ token: null }));
      },
    });

    socket.on("connect_error", () => {
      if (!socket?.active) setTimeout(() => socket?.connect(), 3000);
    });
    socket.on("connect", () => {
      for (const planId of planRoomUsers.keys()) {
        socket?.emit("join-plan", planId);
      }
    });
    socket.on("disconnect", (reason) => {
      console.log("[socket] disconnected:", reason);
    });
  }
  return socket;
}

export function joinPlanRoom(planId: string): () => void {
  const activeSocket = getSocket();
  const users = planRoomUsers.get(planId) ?? 0;
  planRoomUsers.set(planId, users + 1);
  if (users === 0) activeSocket.emit("join-plan", planId);

  let released = false;
  return () => {
    if (released) return;
    released = true;

    const remainingUsers = (planRoomUsers.get(planId) ?? 1) - 1;
    if (remainingUsers > 0) {
      planRoomUsers.set(planId, remainingUsers);
      return;
    }

    planRoomUsers.delete(planId);
    activeSocket.emit("leave-plan", planId);
  };
}