import { cache } from "react";
import { authenticatedApi } from "./authenticated-api";

// Memoización dentro de un render RSC; las respuestas HTTP siguen siendo no-store y por sesión.
export const currentUser = cache(async () => {
  const response = await authenticatedApi("/auth/me");
  return response.ok ? response.json() : null;
});

export const appSettings = cache(async () => {
  const response = await authenticatedApi("/settings");
  return response.ok ? response.json() : null;
});
