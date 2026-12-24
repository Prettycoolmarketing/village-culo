import { BrowserRouter, Routes, Route, Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useState, useEffect, lazy, Suspense } from 'react'
import { seedStore } from './lib/seedStore'
import { syncPublishedContent } from './lib/publicSync'
import { AuthProvider }    from './contexts/AuthContext'

// Seed localStorage from static data on first load
seedStore()
import { ProtectedRoute }  from './components/dashboard/ProtectedRoute'
import { RoleProtectedRoute } from './components/dashboard/RoleProtectedRoute'
import { DashboardLayout } from './components/dashboard/DashboardLayout'
import { Navbar }          from './components/layout/Navbar'
import { Footer }          from './components/layout/Footer'
import { usePageTitle }    from './utils/usePageTitle'

// ─── Public pages ───────────────────────────────────────────────────────────────
import { VillagePage }        from './pages/VillagePage'
import { CreativesPage }      from './pages/CreativesPage'
import { HowCuloWorksPage }   from './pages/HowCuloWorksPage'
import { ArticlePage }        from './pages/ArticlePage'
import { ContactPage }        from './pages/ContactPage'
import { SpeakerPage }        from './pages/SpeakerPage'
import { FoundersPage }       from './pages/FoundersPage'
import { FounderProfilePage } from './pages/FounderProfilePage'
import { StoriesPage }        from './pages/StoriesPage'
import { SourcePlatformPage } from './pages/SourcePlatformPage'
import { TopicPage }          from './pages/TopicPage'
import { EditorialDetailPage } from './pages/EditorialDetailPage'
import { StoryDetailPage }    from './pages/StoryDetailPage'
import { SeriesDetailPage }   from './pages/SeriesDetailPage'
import { AllSeriesPage }      from './pages/AllSeriesPage'
import { IdeasPage }          from './pages/IdeasPage'
import { IdeaDetailPage }     from './pages/IdeaDetailPage'
import { BusinessesPage }     from './pages/BusinessesPage'
import { BusinessProfilePage }from './pages/BusinessProfilePage'
import { MapPage }            from './pages/MapPage'
import { NoticeboardPage }    from './pages/NoticeboardPage'
import { ArchivePage }        from './pages/ArchivePage'
import { ExpertisePage }      from './pages/ExpertisePage'
import { ExpertiseDetailPage }from './pages/ExpertiseDetailPage'
import { LibraryPage }        from './pages/LibraryPage'
import { LibraryDetailPage }  from './pages/LibraryDetailPage'
import { OnboardingPage }    from './pages/OnboardingPage'
import { JoinVillagePage }   from './pages/JoinVillagePage'
import { JoinConfirmPage }   from './pages/JoinConfirmPage'
import { JoinSetupPage }     from './pages/JoinSetupPage'
import { JoinResearchPage }  from './pages/JoinResearchPage'
import { JoinCanvaPaidPage } from './pages/JoinCanvaPaidPage'
import { PcmSitePage }            from './pages/PcmSitePage'
import { PartnersPage }           from './pages/PartnersPage'
import { MarketingLandingPage }    from './pages/marketing/MarketingLandingPage'
import { MarketingPublishingPage } from './pages/marketing/MarketingPublishingPage'
import { MarketingSocialPage }     from './pages/marketing/MarketingSocialPage'
import { FullServicePage }         from './pages/marketing/FullServicePage'
import { MarketingStartPage }      from './pages/marketing/MarketingStartPage'
import { ServiceContactPage }      from './pages/ServiceContactPage'
 import { TermsPage }              from './pages/TermsPage'
 import { PrivacyPolicyPage }      from './pages/PrivacyPolicyPage'

// ─── Dashboard pages ────────────────────────────────────────────────────────────
// Lazy-loaded — this is CAPO/admin/founder-dashboard tooling (~30 routes),
// not the public site a search crawler or first-time visitor ever hits.
// Before this, every single one shipped in the one public bundle, so
// loading the homepage meant downloading all of CAPO's admin tooling too.
import { DashboardLoginPage }        from './pages/dashboard/DashboardLoginPage'
import { DashboardForgotPasswordPage } from './pages/dashboard/DashboardForgotPasswordPage'
import { DashboardResetPasswordPage }  from './pages/dashboard/DashboardResetPasswordPage'
const DashboardProfilePage      = lazy(() => import('./pages/dashboard/DashboardProfilePage').then(m => ({ default: m.DashboardProfilePage })))
const StoryPreviewPage          = lazy(() => import('./pages/dashboard/StoryPreviewPage').then(m => ({ default: m.StoryPreviewPage })))
const DashboardIdeasPage        = lazy(() => import('./pages/dashboard/DashboardIdeasPage').then(m => ({ default: m.DashboardIdeasPage })))
const DashboardLibraryPage      = lazy(() => import('./pages/dashboard/DashboardLibraryPage').then(m => ({ default: m.DashboardLibraryPage })))
const DashboardMediaPage        = lazy(() => import('./pages/dashboard/DashboardMediaPage').then(m => ({ default: m.DashboardMediaPage })))
const DashboardImportSourcesPage= lazy(() => import('./pages/dashboard/DashboardImportSourcesPage').then(m => ({ default: m.DashboardImportSourcesPage })))
const DashboardImportContentPage= lazy(() => import('./pages/dashboard/DashboardImportContentPage').then(m => ({ default: m.DashboardImportContentPage })))
const DashboardArchiveFoundPage = lazy(() => import('./pages/dashboard/DashboardArchiveFoundPage').then(m => ({ default: m.DashboardArchiveFoundPage })))
const DashboardCanvaCallbackPage= lazy(() => import('./pages/dashboard/DashboardCanvaCallbackPage').then(m => ({ default: m.DashboardCanvaCallbackPage })))
const DashboardSettingsPage         = lazy(() => import('./pages/dashboard/DashboardSettingsPage').then(m => ({ default: m.DashboardSettingsPage })))
const DashboardPublishPage          = lazy(() => import('./pages/dashboard/DashboardPublishPage').then(m => ({ default: m.DashboardPublishPage })))
const DashboardCuratedFounderBuilderPage = lazy(() => import('./pages/dashboard/DashboardCuratedFounderBuilderPage').then(m => ({ default: m.DashboardCuratedFounderBuilderPage })))
const DashboardBulkImportPage            = lazy(() => import('./pages/dashboard/DashboardBulkImportPage').then(m => ({ default: m.DashboardBulkImportPage })))
const VillageHQOverviewPage              = lazy(() => import('./pages/dashboard/village/VillageHQOverviewPage').then(m => ({ default: m.VillageHQOverviewPage })))
const VillageCuratedFoundersPage         = lazy(() => import('./pages/dashboard/village/VillageCuratedFoundersPage').then(m => ({ default: m.VillageCuratedFoundersPage })))
const VillageEmailExportPage             = lazy(() => import('./pages/dashboard/village/VillageEmailExportPage').then(m => ({ default: m.VillageEmailExportPage })))
const VillageTrainingPage                = lazy(() => import('./pages/dashboard/village/VillageTrainingPage').then(m => ({ default: m.VillageTrainingPage })))
const VillageSettingsPage                = lazy(() => import('./pages/dashboard/village/VillageSettingsPage').then(m => ({ default: m.VillageSettingsPage })))
const CapoTeamPage                       = lazy(() => import('./pages/dashboard/village/CapoTeamPage').then(m => ({ default: m.CapoTeamPage })))
const CapoOpportunitiesHubPage           = lazy(() => import('./pages/dashboard/village/CapoOpportunitiesHubPage').then(m => ({ default: m.CapoOpportunitiesHubPage })))
const VillageCreativeMembersPage         = lazy(() => import('./pages/dashboard/village/VillageCreativeMembersPage').then(m => ({ default: m.VillageCreativeMembersPage })))
const VillageCreativeFeedbackPage        = lazy(() => import('./pages/dashboard/village/VillageCreativeFeedbackPage').then(m => ({ default: m.VillageCreativeFeedbackPage })))
const DashboardCreativesPage             = lazy(() => import('./pages/dashboard/DashboardCreativesPage').then(m => ({ default: m.DashboardCreativesPage })))
const PcmClientsPage                     = lazy(() => import('./pages/dashboard/pcm/PcmClientsPage').then(m => ({ default: m.PcmClientsPage })))
const PcmClientDetailPage                = lazy(() => import('./pages/dashboard/pcm/PcmClientDetailPage').then(m => ({ default: m.PcmClientDetailPage })))
const PcmLeadsPage                       = lazy(() => import('./pages/dashboard/pcm/PcmLeadsPage').then(m => ({ default: m.PcmLeadsPage })))
import { ClaimProfilePage }             from './pages/ClaimProfilePage'
import { CAPO_PERMISSIONS } from './utils/permissions'

// ─── Scroll restoration ───────────────────────────────────────────────────────
// BrowserRouter doesn't reset scroll position on navigation — without this,
// clicking a story/article link while scrolled partway down a list opens the
// new page at that same scroll offset instead of the top.
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

// ─── 404 ────────────────────────────────────────────────────────────────────────

function NotFound() {
  usePageTitle('Page Not Found')
  return (
    <main className="min-h-screen bg-background flex items-center justify-center px-4 pt-16">
      <div className="text-center max-w-lg">
        <div
          className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6"
          aria-hidden="true"
        >
          <svg className="w-10 h-10 text-primary/30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
        </div>
        <p className="font-body text-xs font-semibold text-primary uppercase tracking-widest mb-3">
          404 — Not Found
        </p>
        <h1 className="font-heading text-4xl sm:text-5xl font-bold text-charcoal mb-4 leading-tight">
          This path hasn't been built in the Village yet.
        </h1>
        <p className="font-body text-lg text-muted leading-relaxed mb-8">
          The page you're looking for doesn't exist, or may have moved.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/" className="px-5 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-[#9C4624] transition-colors">
            Back to Village
          </Link>
          <Link to="/archive" className="px-5 py-2.5 border border-border text-charcoal text-sm font-medium rounded-xl hover:border-primary hover:text-primary transition-colors">
            Search the Archive
          </Link>
          <Link to="/onboarding" className="px-5 py-2.5 border border-border text-charcoal text-sm font-medium rounded-xl hover:border-primary hover:text-primary transition-colors">
            Become a Publisher
          </Link>
        </div>
      </div>
    </main>
  )
}

// ─── Public layout (wraps all public-facing routes) ─────────────────────────────

function PublicLayout() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <Navbar />
      <div className="flex-1">
        <Outlet />
      </div>
      <Footer />
    </div>
  )
}

// ─── App ────────────────────────────────────────────────────────────────────────

export default function App() {
  // getStories()/getFounder()/etc. are plain synchronous cache reads with no
  // built-in reactivity, so once syncPublishedContent() lands fresh data
  // nothing re-renders on its own — this re-render is what actually makes
  // the freshly-synced data show up, instead of whatever was cached from
  // this tab's last visit (the cause of pages looking "different" until a
  // hard refresh).
  const [, setSyncTick] = useState(0)
  useEffect(() => { void syncPublishedContent().then(() => setSyncTick(t => t + 1)) }, [])
  return (
    <BrowserRouter>
      <AuthProvider>
        <ScrollToTop />
        <Suspense fallback={null}>
        <Routes>

          {/* Standalone, no Navbar/Footer — same reason /dashboard/login is
              outside PublicLayout. Staged at /join (not the homepage) so it
              doesn't disturb the live "coming soon" waitlist while the
              Canva app is still in review — move/link this to
              culovillage.com's main flow once it's ready to go live.
              Deep-linked from the Canva Marketplace app via ?source=canva
              once it's live. */}
          <Route path="/join" element={<JoinVillagePage />} />
          {/* Preview of the standalone prettycoolmarketing.com one-pager (the
              real thing is served by hostname in main.tsx). noindex here. */}
          <Route path="/pcm-site" element={<PcmSitePage />} />
          {/* Easier to remember/spell than /join?source=canva for anyone
              typing it manually or reading it off a screen — same page,
              same query param, just a shorter door in. */}
          <Route path="/joincanva" element={<Navigate to="/join?source=canva" replace />} />
          {/* The link for a user who clicks "Culo Creatives" from inside
              Canva's own app directory/Marketplace listing — a real account,
              same as /joincanva. Kept as its own URL (rather than reusing
              /joincanva) so CAPO can later tell "came from the Marketplace
              listing" apart from "clicked the button on culovillage.com". */}
          <Route path="/canvamarketplace" element={<Navigate to="/join?source=canva&via=marketplace" replace />} />
          {/* Where Supabase's confirmation email link actually lands (see
              AuthContext.signUp's redirectPath) — set password first, before
              ever reaching the dashboard. */}
          <Route path="/join/confirm" element={<JoinConfirmPage />} />
          <Route path="/join/setup" element={<JoinSetupPage />} />
          <Route path="/join/research" element={<JoinResearchPage />} />
          {/* The pricing lock-in + simplified profile step, styled like the
              founder profile they're building. */}
          {/* Where CANVA_UPSELL_PAYMENT_LINK redirects after a completed
              checkout — the in-app "10 free tries used up" upsell inside
              the Canva app itself, where no founder record exists yet. */}
          <Route path="/join/canva-paid" element={<JoinCanvaPaidPage />} />

          {/* ── Dashboard (no public nav) ──────────────────────────────────── */}
          <Route path="/dashboard/login" element={<DashboardLoginPage />} />
          <Route path="/dashboard/forgot-password" element={<DashboardForgotPasswordPage />} />
          <Route path="/dashboard/reset-password" element={<DashboardResetPasswordPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="import-content" replace />} />
            <Route path="home"           element={<Navigate to="/dashboard/import-content" replace />} />
            <Route path="profile"        element={<DashboardProfilePage />}      />
            <Route path="preview/:importId" element={<StoryPreviewPage />}       />
            {/* Advanced business editing (Services, Discovery, Partnerships) moved into Profile's Businesses tab */}
            <Route path="businesses"     element={<Navigate to="/dashboard/profile?tab=businesses" replace />}   />
            <Route path="publish"         element={<DashboardPublishPage />}      />
            {/* Story editing moved into Profile's Content tab */}
            <Route path="stories"        element={<Navigate to="/dashboard/profile?tab=content&contentSubTab=published" replace />}      />
            <Route path="ideas"          element={<DashboardIdeasPage />}        />
            <Route path="library"        element={<DashboardLibraryPage />}      />
            <Route path="media"          element={<DashboardMediaPage />}        />
            <Route path="import-sources" element={<DashboardImportSourcesPage />}/>
            <Route path="import-content" element={<DashboardImportContentPage />}/>
            <Route path="archive-found"  element={<DashboardArchiveFoundPage />}  />
            {/* Imported content lives inside Ready to Publish / Needs More
                Value now — the separate per-platform browsing tab is gone,
                see DashboardProfilePage's Content tab. */}
            <Route path="villager"       element={<Navigate to="/dashboard/profile?tab=content&contentSubTab=ready" replace />} />
            {/* Welcome and Import merged into one page/box — this keeps old
                bookmarks and every post-signup/login redirect that still
                points here (JoinConfirmPage, DashboardLoginPage, etc.)
                working instead of 404ing. */}
            <Route path="welcome"        element={<Navigate to="/dashboard/import-content" replace />} />
            {/* Series is its own top-level tab in Profile's Content section now */}
            <Route path="series"         element={<Navigate to="/dashboard/profile?tab=content&contentSubTab=series" replace />} />
            <Route path="canva/callback" element={<DashboardCanvaCallbackPage />}/>
            {/* Opportunities, Revenue, Claims, Spotlight, Sources and Partners
                are now sub-tabs of one "Opportunities" hub (see
                CapoOpportunitiesHubPage) — these keep old links/bookmarks
                working instead of 404ing. */}
            <Route path="opportunities"  element={<Navigate to="/dashboard/village/opportunities?tab=opportunities" replace />} />
            <Route path="revenue"           element={<Navigate to="/dashboard/village/opportunities?tab=revenue" replace />} />
            <Route path="village/opportunities" element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.overview}><CapoOpportunitiesHubPage /></RoleProtectedRoute>} />
            {/* Superseded by the Founders page (village/founders) — this was
                a separate curated/pending/claimed listing with no nav link
                of its own, now consolidated there. */}
            <Route path="curated-profiles" element={<Navigate to="/dashboard/village/founders" replace />} />
            <Route path="curated-profiles/new" element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.founders}><DashboardCuratedFounderBuilderPage /></RoleProtectedRoute>} />
            <Route path="bulk-import"          element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.imports}><DashboardBulkImportPage /></RoleProtectedRoute>}            />
            <Route path="village"              element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.overview}><VillageHQOverviewPage /></RoleProtectedRoute>}              />
            {/* Union of founders + imports permissions — Bulk Import (moderator-
                accessible) is now a tab on this page, which is otherwise
                editor-gated, so this route has to admit either role. */}
            <Route path="village/founders"     element={<RoleProtectedRoute allow={[...new Set([...CAPO_PERMISSIONS.founders, ...CAPO_PERMISSIONS.imports])]}><VillageCuratedFoundersPage /></RoleProtectedRoute>}         />
            <Route path="village/claims"       element={<Navigate to="/dashboard/village/opportunities?tab=claims" replace />} />
            {/* Bulk Import is now the "Bulk Import" tab on the Founders page —
                importing founders is a founders operation, not a system one. */}
            <Route path="village/imports"      element={<Navigate to="/dashboard/village/founders?tab=imports" replace />} />
            <Route path="village/emails"       element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.emails}><VillageEmailExportPage /></RoleProtectedRoute>}             />
            {/* Union of every section a Capo-role staff member can actually
                reach — training explains all of it, so it shouldn't be
                gated tighter than the narrowest section it covers. */}
            <Route path="village/training"     element={<RoleProtectedRoute allow={[...new Set([...CAPO_PERMISSIONS.founders, ...CAPO_PERMISSIONS.emails, ...CAPO_PERMISSIONS.pcm])]}><VillageTrainingPage /></RoleProtectedRoute>}     />
            <Route path="village/spotlight"    element={<Navigate to="/dashboard/village/opportunities?tab=spotlight" replace />} />
            <Route path="village/featured"     element={<Navigate to="/dashboard/village/opportunities?tab=spotlight" replace />}                                                              />
            <Route path="village/editorial"    element={<Navigate to="/dashboard/village/opportunities?tab=spotlight" replace />}                                                              />
            <Route path="village/sources"      element={<Navigate to="/dashboard/village/opportunities?tab=sources" replace />} />
            <Route path="village/partners"     element={<Navigate to="/dashboard/village/opportunities?tab=partners" replace />} />
            {/* Merged into Village Overview's Analytics tab. */}
            <Route path="village/analytics"    element={<Navigate to="/dashboard/village" replace />} />
            <Route path="village/settings"     element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.settings}><VillageSettingsPage /></RoleProtectedRoute>}                />
            <Route path="village/team"         element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.team}><CapoTeamPage /></RoleProtectedRoute>}                          />
            <Route path="settings"         element={<DashboardSettingsPage />}        />

            {/* ── Pretty Cool Marketing — done-for-you service client tracker ── */}
            <Route path="pcm"              element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.pcm}><PcmClientsPage /></RoleProtectedRoute>}      />
            <Route path="pcm/leads"        element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.pcm}><PcmLeadsPage /></RoleProtectedRoute>}        />
            <Route path="pcm/:clientId"    element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.pcm}><PcmClientDetailPage /></RoleProtectedRoute>} />

            <Route path="creatives"        element={<DashboardCreativesPage />}       />
            {/* Usage moved into Village Overview's Usage tab. */}
            <Route path="village/usage"    element={<Navigate to="/dashboard/village" replace />} />
            <Route path="village/creative-members" element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.usage}><VillageCreativeMembersPage /></RoleProtectedRoute>} />
            <Route path="village/creative-feedback" element={<RoleProtectedRoute allow={CAPO_PERMISSIONS.creativeFeedback}><VillageCreativeFeedbackPage /></RoleProtectedRoute>} />
          </Route>

          {/* ── Public site (with Navbar + Footer) ────────────────────────── */}
          <Route element={<PublicLayout />}>
            <Route path="/"                   element={<VillagePage />}          />
            <Route path="/how-culo-works"     element={<HowCuloWorksPage />}     />
            <Route path="/articles/:importId" element={<ArticlePage />}          />
            <Route path="/culocreatives"      element={<CreativesPage />}        />
            {/* Both kept working, not removed — /creatives is on file as the
                Canva app's own submitted Support URL in the Developer
                Portal, and /how-culo-canva was the previous canonical URL
                (still linked from wherever it was shared before). Update
                the Developer Portal to /culocreatives when convenient;
                these redirects mean nothing breaks in the meantime either way. */}
            <Route path="/creatives"          element={<Navigate to="/culocreatives" replace />} />
            <Route path="/how-culo-canva"     element={<Navigate to="/culocreatives" replace />} />
            <Route path="/culocontact"        element={<ContactPage />}          />
            <Route path="/speaker"            element={<SpeakerPage />}          />
            <Route path="/piazza"             element={<Navigate to="/" replace />}      />
            <Route path="/founders"           element={<FoundersPage />}         />
            <Route path="/founders/:slug"     element={<FounderProfilePage />}   />
            <Route path="/stories"            element={<StoriesPage />}          />
            <Route path="/series"             element={<AllSeriesPage />}        />
            <Route path="/from/:platform"     element={<SourcePlatformPage />}   />
            <Route path="/topics/:slug"       element={<TopicPage />}            />
            <Route path="/editorial/:slug"    element={<EditorialDetailPage />}  />
            <Route path="/stories/:slug"      element={<StoryDetailPage />}      />
            <Route path="/series/:slug"       element={<SeriesDetailPage />}     />
            <Route path="/ideas"              element={<IdeasPage />}            />
            <Route path="/ideas/:slug"        element={<IdeaDetailPage />}       />
            <Route path="/businesses"         element={<BusinessesPage />}       />
            <Route path="/mercato"            element={<Navigate to="/businesses" replace />} />
            <Route path="/businesses/:slug"   element={<BusinessProfilePage />}  />
            <Route path="/map"                element={<MapPage />}              />
            <Route path="/noticeboard"        element={<NoticeboardPage />}      />
            <Route path="/archive"            element={<ArchivePage />}          />
            <Route path="/expertise"          element={<ExpertisePage />}        />
            <Route path="/expertise/:slug"    element={<ExpertiseDetailPage />}  />
            <Route path="/library"            element={<LibraryPage />}          />
            <Route path="/library/:slug"      element={<LibraryDetailPage />}    />
            <Route path="/onboarding"         element={<OnboardingPage />}       />
            <Route path="/partners"               element={<PartnersPage />}            />
            <Route path="/marketing"              element={<MarketingLandingPage />}    />
            <Route path="/marketing/publishing"   element={<MarketingPublishingPage />} />
            <Route path="/marketing/social"       element={<MarketingSocialPage />}     />
            <Route path="/fullservice"            element={<FullServicePage />}         />
            <Route path="/marketing/start"        element={<MarketingStartPage />}      />
            <Route path="/contactshakas"         element={<ServiceContactPage />}      />
            <Route path="/servicecontact"         element={<Navigate to="/contactshakas" replace />} />
            <Route path="/terms"                  element={<TermsPage />}               />
            <Route path="/privacy"                element={<PrivacyPolicyPage />}       />
            <Route path="/claim/:slug"        element={<ClaimProfilePage />}     />
            <Route path="*"                   element={<NotFound />}             />
          </Route>

        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}
