import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./auth/AuthContext";
import { RequireAuth } from "./auth/RequireAuth";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { CampaignsPage } from "./pages/CampaignsPage";
import { NewCampaignPage } from "./pages/NewCampaignPage";
import { CampaignDetailPage } from "./pages/CampaignDetailPage";
import { AdDetailPage } from "./pages/AdDetailPage";
import { MarketingInboxPage } from "./pages/MarketingInboxPage";
import { MarketingAdReviewPage } from "./pages/MarketingAdReviewPage";
import { BrandInboxPage } from "./pages/BrandInboxPage";
import { BrandCampaignReviewPage } from "./pages/BrandCampaignReviewPage";
import { ComplianceInboxPage } from "./pages/ComplianceInboxPage";
import { ComplianceCampaignReviewPage } from "./pages/ComplianceCampaignReviewPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const CREATOR_ROLES = ["creator", "admin"] as const;

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route
              path="/admin"
              element={
                <RequireAuth roles={["admin"]}>
                  <AdminDashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/campaigns"
              element={
                <RequireAuth roles={CREATOR_ROLES}>
                  <CampaignsPage />
                </RequireAuth>
              }
            />
            <Route
              path="/campaigns/new"
              element={
                <RequireAuth roles={CREATOR_ROLES}>
                  <NewCampaignPage />
                </RequireAuth>
              }
            />
            <Route
              path="/campaigns/:id"
              element={
                <RequireAuth roles={CREATOR_ROLES}>
                  <CampaignDetailPage />
                </RequireAuth>
              }
            />
            <Route
              path="/campaigns/:id/ads/:adId"
              element={
                <RequireAuth roles={CREATOR_ROLES}>
                  <AdDetailPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/marketing"
              element={
                <RequireAuth roles={["marketing_reviewer"]}>
                  <MarketingInboxPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/marketing/ads/:adId"
              element={
                <RequireAuth roles={["marketing_reviewer"]}>
                  <MarketingAdReviewPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/brand"
              element={
                <RequireAuth roles={["brand_reviewer"]}>
                  <BrandInboxPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/brand/campaigns/:id"
              element={
                <RequireAuth roles={["brand_reviewer"]}>
                  <BrandCampaignReviewPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/compliance"
              element={
                <RequireAuth roles={["compliance_reviewer"]}>
                  <ComplianceInboxPage />
                </RequireAuth>
              }
            />
            <Route
              path="/review/compliance/campaigns/:id"
              element={
                <RequireAuth roles={["compliance_reviewer"]}>
                  <ComplianceCampaignReviewPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
