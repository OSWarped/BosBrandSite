"use client";

import { useEffect } from "react";
import { bag } from "@/lib/commerce/bag-store";

/** Empties the bag once an order is confirmed. Renders nothing. */
export function ClearBag() {
  useEffect(() => bag.clear(), []);
  return null;
}
