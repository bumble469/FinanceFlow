"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { enablePush } from "@/lib/push-client";

export function PushToggle() {
  const [busy, setBusy] = useState(false);

  async function onEnable() {
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    if (r === "ok") toast.success("Push notifications enabled on this device");
    else if (r === "denied") toast.error("Notifications are blocked in your browser settings");
    else toast.error("Push isn't supported in this browser");
  }

  return (
    <Button className="cursor-pointer" onClick={onEnable} disabled={busy}>
      {busy ? "Enabling..." : "Enable push notifications"}
    </Button>
  );
}