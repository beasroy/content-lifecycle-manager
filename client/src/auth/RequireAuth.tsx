import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { PageLoading } from "../components/PageLoading";
import type { Role } from "../types";

type RequireAuthProps = {
  children: ReactNode;
  /** When set, the signed-in user must hold one of these roles. */
  roles?: readonly Role[];
};

/**
 * Gate for authenticated routes.
 *
 * The `isLoading` branch is the important one: the session lives in an
 * httpOnly cookie, so on a fresh page load we genuinely don't know who the user
 * is until `/auth/me` answers. Redirecting during that window would throw a
 * signed-in user out to /login on every refresh.
 *
 * This is convenience only — the API re-checks role on every request, so a
 * user who edits their way past this guard still gets a 403 from the server.
 */
export function RequireAuth({ children, roles }: Readonly<RequireAuthProps>) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <PageLoading label="Checking your session…" />;

  if (!user) {
    // Remember where they were headed so login can send them back.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
