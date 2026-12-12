"use client";
import { useEffect, useState } from "react";
import { getUserUpload, type UserUpload } from "./localStore";

// Reads localStorage on mount (not during render, so server-rendered HTML
// and the first client render match - the upload briefly isn't shown until
// this effect runs, which is the standard trade-off for client-only state).
export function useUserUpload(): UserUpload | null {
  const [upload, setUpload] = useState<UserUpload | null>(null);
  useEffect(() => {
    setUpload(getUserUpload());
  }, []);
  return upload;
}
