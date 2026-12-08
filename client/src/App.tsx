import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense, useEffect } from "react";
import NotFound from "@/pages/NotFound";
import { Route, Switch, Redirect } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Interview from "./pages/Interview";
import VIASurvey from "./pages/VIASurvey";
import VIAResults from "./pages/VIAResults";
import ClientDashboard from "./pages/ClientDashboard";
import CounselorDashboard from "./pages/CounselorDashboard";
import ClientProfile from "./pages/ClientProfile";
import Background from "./pages/Background";
import IpipSurvey from "./pages/IpipSurvey";
import IpipResults from "./pages/IpipResults";
import MyReport from "./pages/MyReport";
import WowReportBetaPreview, { WowReportBetaPreviewDemo } from "./pages/WowReportBetaPreview";
import ReportDesignBetaPreview, { ReportDesignBetaPreviewDemo } from "./pages/ReportDesignBetaPreview";
import FaithfulLayoutBetaPreview, { FaithfulLayoutBetaPreviewDemo } from "./pages/FaithfulLayoutBetaPreview";
import CareerExplorer from "./pages/CareerExplorer";
import AICoaching from "./pages/AICoaching";
import PHHome from "./pages/ph/PHHome";
import PHCoaching from "./pages/ph/PHCoaching";
import PHTraining from "./pages/ph/PHTraining";
import PHAbout from "./pages/ph/PHAbout";
import PreviewMode from "./pages/PreviewMode";
import ResultsHeld from "./pages/ResultsHeld";
import { InstallPrompt } from "./components/InstallPrompt";
import { LifeworkLayout } from "./components/LifeworkLayout";
import DataSecurity from "@/pages/DataSecurity";
import LifeworkStorybrand from "@/pages/LifeworkStorybrand";
import LifeworkPricing from "@/pages/LifeworkPricing";
import LifeworkStandalone from "@/pages/LifeworkStandalone";
import { CounsellorPinGate } from "./components/CounsellorPinGate";
import {
  PreviewClientDashboard,
  PreviewInterview,
  PreviewInterviewForm,
  PreviewBackground,
  PreviewVIASurvey,
  PreviewVIAResults,
  PreviewHome,
  PreviewIpipSurvey,
  PreviewIpipResults,
  PreviewMyReport,
  PreviewCareerExplorer,
} from "./preview/PreviewPages";
import CounsellorCareerExplorer from "./pages/CounsellorCareerExplorer";
import DebriefChat from "./pages/DebriefChat";
import JobsExplorer from "./pages/JobsExplorer";
import CounsellorPortalPage from "./pages/CounsellorPortalPage";
import ClientExperienceAudit from "./pages/ClientExperienceAudit";
import CompanyUniversePage from "./pages/CompanyUniversePage";
import BlogWriter from "./pages/ph/BlogWriter";
import { isPenningtonHennessyHostname, isStandaloneLifeworkDomain } from "@/lib/lifeworkDomain";
import LifeworkWebinar from "./pages/LifeworkWebinar";
import SagePrototype from "./pages/SagePrototype";
import TestimonialsManager from "./pages/TestimonialsManager";
import TestimonialDraftSubmission from "./pages/TestimonialDraftSubmission";
import ClientTestimonialSubmission from "./pages/ClientTestimonialSubmission";
import LifeworkLandingConcepts from "./pages/LifeworkLandingConcepts";
import LifeworkCoachPartner from "./pages/LifeworkCoachPartner";
import SageFirstEncounterSample from "./pages/SageFirstEncounterSample";
import FinalCoachingStage from "./pages/FinalCoachingStage";

// Preview-only transfer: production builds remove the route and its resources.
const BriefingBuilder = import.meta.env.DEV ? lazy(() => import("./pages/BriefingBuilder")) : null;

function DomainDocumentBranding() {
  useEffect(() => {
    const isLifeworkPath = isStandaloneLifeworkDomain();
    const title = isLifeworkPath ? "LifeworkPath" : "Pennington Hennessy";
    const description = isLifeworkPath
      ? "LifeworkPath career analysis: find work that fits who you are."
      : "Professional development coaching and training for lawyers and professional services firms. Pennington Hennessy.";

    document.title = title;
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", title);
  }, []);

  return null;
}

function RootRoute() {
  return isStandaloneLifeworkDomain()
    ? <LifeworkLandingConcepts forcedConcept="field-notes" reviewOnly={false} />
    : <PHHome />;
}

function LegacyLifeworkRoute() {
  const redirectToStandaloneDomain =
    typeof window !== "undefined" && isPenningtonHennessyHostname(window.location.hostname);

  useEffect(() => {
    if (redirectToStandaloneDomain) {
      window.location.replace(`https://lifeworkpath.com/${window.location.search}`);
    }
  }, [redirectToStandaloneDomain]);

  if (redirectToStandaloneDomain) {
    return null;
  }

  return <LifeworkLayout><Home /></LifeworkLayout>;
}

function Router() {
  return (
    <Switch>
      {BriefingBuilder && <Route path="/briefing-builder"><Suspense fallback={<p style={{ padding: 40 }}>Opening LifeWork Briefing Builder…</p>}><BriefingBuilder /></Suspense></Route>}
      {BriefingBuilder && <Route path="/briefing-builder/"><Suspense fallback={<p style={{ padding: 40 }}>Opening LifeWork Briefing Builder…</p>}><BriefingBuilder /></Suspense></Route>}
      {/* ── Pennington Hennessy marketing site (root) ── */}
      <Route path="/" component={RootRoute} />
      <Route path="/coaches" component={LifeworkCoachPartner} />
      <Route path="/coaching" component={PHCoaching} />
      <Route path="/training" component={PHTraining} />
      <Route path="/about" component={PHAbout} />
      <Route path="/data-security" component={DataSecurity} />
      <Route path="/lifework-storybrand" component={LifeworkStorybrand} />
      <Route path="/lifework/storybrand" component={LifeworkStorybrand} />
      <Route path="/lifework/pricing" component={LifeworkPricing} />
      <Route path="/lifework-standalone" component={LifeworkStandalone} />
      <Route path="/lifework/standalone" component={LifeworkStandalone} />
      <Route path="/lifework-designs/journal">{() => <LifeworkLandingConcepts />}</Route>
      <Route path="/lifework-designs/title-page">{() => <LifeworkLandingConcepts />}</Route>
      <Route path="/lifework-designs/field-notes">{() => <LifeworkLandingConcepts />}</Route>
      <Route path="/webinar" component={LifeworkWebinar} />
      <Route path="/lifework/webinar" component={LifeworkWebinar} />
      <Route path="/feedback" component={TestimonialDraftSubmission} />
      <Route path="/share-your-experience" component={ClientTestimonialSubmission} />
      <Route path="/client-preview/sage" component={SageFirstEncounterSample} />
      <Route path="/sage-lab">{() => <LifeworkLayout><SagePrototype /></LifeworkLayout>}</Route>
      <Route path="/ai-coaching" component={AICoaching} />

      {/* Results held — shown after completing VIA or IPIP (withheld until Wow Report session) ── */}
      <Route path="/results-held/via">{() => <LifeworkLayout><ResultsHeld assessmentName="VIA Character Strengths" /></LifeworkLayout>}</Route>
      <Route path="/results-held/ipip">{() => <LifeworkLayout><ResultsHeld assessmentName="Personality Profile" /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/results-held/via">{() => <LifeworkLayout><ResultsHeld assessmentName="VIA Character Strengths" /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/results-held/ipip">{() => <LifeworkLayout><ResultsHeld assessmentName="Personality Profile" /></LifeworkLayout>}</Route>

      {/* ── Lifework app (under /coaching/lifework) ── */}
      <Route path="/coaching/lifework" component={LegacyLifeworkRoute} />
      <Route path="/coaching/lifework/interview">{() => <LifeworkLayout><Interview /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/background">{() => <LifeworkLayout><Background /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/via">{() => <LifeworkLayout><VIASurvey /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/via/results">{() => <LifeworkLayout><VIAResults /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/ipip-survey">{() => <LifeworkLayout><IpipSurvey /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/ipip-results">{() => <LifeworkLayout><IpipResults /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/ipip/results">{() => <LifeworkLayout><IpipResults /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/my-report">{() => <LifeworkLayout><MyReport /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/lifework-coaching">{() => <LifeworkLayout><FinalCoachingStage /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/career-explorer">{() => <LifeworkLayout><CareerExplorer /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/jobs">{() => <LifeworkLayout><JobsExplorer /></LifeworkLayout>}</Route>
      <Route path="/coaching/lifework/webinar" component={LifeworkWebinar} />

      {/* Backward-compatible redirects from old /lifework/* paths */}
      <Route path="/lifework"><Redirect to="/coaching/lifework" /></Route>
      <Route path="/lifework/interview"><Redirect to="/coaching/lifework/interview" /></Route>
      <Route path="/lifework/background"><Redirect to="/coaching/lifework/background" /></Route>
      <Route path="/lifework/via"><Redirect to="/coaching/lifework/via" /></Route>
      <Route path="/lifework/via/results"><Redirect to="/coaching/lifework/via/results" /></Route>
      <Route path="/lifework/ipip-survey"><Redirect to="/coaching/lifework/ipip-survey" /></Route>
      <Route path="/lifework/ipip-results"><Redirect to="/coaching/lifework/ipip-results" /></Route>
      <Route path="/lifework/my-report"><Redirect to="/coaching/lifework/my-report" /></Route>
      <Route path="/lifework/career-explorer"><Redirect to="/coaching/lifework/career-explorer" /></Route>
      <Route path="/dashboard">{() => <LifeworkLayout><ClientDashboard /></LifeworkLayout>}</Route>
      <Route path="/counselor">{() => <CounsellorPinGate><CounselorDashboard /></CounsellorPinGate>}</Route>
      <Route path="/counselor/universe">{() => <CounsellorPinGate><CompanyUniversePage /></CounsellorPinGate>}</Route>
      <Route path="/counselor/testimonials">{() => <CounsellorPinGate><TestimonialsManager /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client-audit">{() => <CounsellorPinGate><ClientExperienceAudit /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client-audit/:screen">{() => <CounsellorPinGate><ClientExperienceAudit /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id/career-explorer">{(params) => <CounsellorPinGate><CounsellorCareerExplorer /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id/portal">{(params) => <CounsellorPinGate><CounsellorPortalPage /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id/wow-beta-1/:betaId">{() => <CounsellorPinGate><WowReportBetaPreview /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id/report-design-beta-1/:betaId">{() => <CounsellorPinGate><ReportDesignBetaPreview /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id/faithful-layout-beta-1/:betaId">{() => <CounsellorPinGate><FaithfulLayoutBetaPreview /></CounsellorPinGate>}</Route>
      <Route path="/counselor/client/:id">{(params) => <CounsellorPinGate><ClientProfile /></CounsellorPinGate>}</Route>

      {/* Legacy /ph/* redirects kept for backward compatibility */}
      <Route path="/ph" component={PHHome} />
      <Route path="/ph/coaching" component={PHCoaching} />
      <Route path="/ph/training" component={PHTraining} />
      <Route path="/ph/about" component={PHAbout} />

      {/* Legacy bare Lifework routes — kept so existing bookmarks still work */}
      <Route path="/interview">{() => <LifeworkLayout><Interview /></LifeworkLayout>}</Route>
      <Route path="/background">{() => <LifeworkLayout><Background /></LifeworkLayout>}</Route>
      <Route path="/via">{() => <LifeworkLayout><VIASurvey /></LifeworkLayout>}</Route>
      <Route path="/via/results">{() => <LifeworkLayout><VIAResults /></LifeworkLayout>}</Route>
      <Route path="/ipip-survey">{() => <LifeworkLayout><IpipSurvey /></LifeworkLayout>}</Route>
      <Route path="/ipip-results">{() => <LifeworkLayout><IpipResults /></LifeworkLayout>}</Route>
      <Route path="/ipip/results">{() => <LifeworkLayout><IpipResults /></LifeworkLayout>}</Route>
      <Route path="/my-report">{() => <LifeworkLayout><MyReport /></LifeworkLayout>}</Route>
      <Route path="/lifework-coaching">{() => <LifeworkLayout><FinalCoachingStage /></LifeworkLayout>}</Route>
      <Route path="/career-explorer">{() => <LifeworkLayout><CareerExplorer /></LifeworkLayout>}</Route>

      {/* ── Preview Mode (counsellor-only, no auth required) ── */}
      <Route path="/preview" component={PreviewMode} />
      <Route path="/preview/home" component={PreviewHome} />
      <Route path="/preview/dashboard" component={PreviewClientDashboard} />
      <Route path="/preview/interview" component={PreviewInterview} />
      <Route path="/preview/interview-form" component={PreviewInterviewForm} />
      <Route path="/preview/background" component={PreviewBackground} />
      <Route path="/preview/via" component={PreviewVIASurvey} />
      <Route path="/preview/via/results" component={PreviewVIAResults} />
      <Route path="/preview/results-held/via">{() => <ResultsHeld assessmentName="VIA Character Strengths" />}</Route>
      <Route path="/preview/ipip-survey" component={PreviewIpipSurvey} />
      <Route path="/preview/ipip-results" component={PreviewIpipResults} />
      <Route path="/preview/results-held/ipip">{() => <ResultsHeld assessmentName="Personality Profile" />}</Route>
      <Route path="/preview/my-report" component={PreviewMyReport} />
      <Route path="/preview/career-explorer" component={PreviewCareerExplorer} />
      <Route path="/preview/wow-report-beta-1" component={WowReportBetaPreviewDemo} />
      <Route path="/preview/report-design-beta-1" component={ReportDesignBetaPreviewDemo} />
      <Route path="/preview/faithful-layout-beta-1" component={FaithfulLayoutBetaPreviewDemo} />

      {/* ── Blog Writing Machine (counsellor/coach-facing, on PH site) ── */}
      <Route path="/lifework/blog-writer" component={BlogWriter} />

      {/* ── Debrief prep (password-gated, no Manus login required) ── */}
      <Route path="/debrief" component={DebriefChat} />

      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <DomainDocumentBranding />
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <Router />
          <InstallPrompt />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
