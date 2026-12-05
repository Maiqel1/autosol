"use client";

import { useEffect, useState } from "react";
import { clearToken, getToken } from "@/lib/auth";

export function LogoutButton() {
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => setLoggedIn(getToken() !== null), []);

  if (!loggedIn) return null;
  return (
    <button
      type="button"
      onClick={() => {
        clearToken();
        window.location.assign("/login");
      }}
      className="text-xs text-neutral-500 hover:text-neutral-900"
    >
      Log out
    </button>
  );
}
