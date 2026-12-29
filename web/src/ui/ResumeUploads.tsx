"use client";

import { useEffect } from "react";
import { resumeUploads } from "@/capture/uploader";

export function ResumeUploads({ userId }: { userId: string }) {
  useEffect(() => {
    void resumeUploads(userId);
  }, [userId]);
  return null;
}
