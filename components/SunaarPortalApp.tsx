"use client";

import { BullionOperationsPortal } from "@/components/BullionOperationsPortal";
import { DemoAccessGate } from "@/components/DemoAccessGate";

export function SunaarPortalApp() {
  return (
    <DemoAccessGate>
      {(session) => <BullionOperationsPortal session={session} />}
    </DemoAccessGate>
  );
}
