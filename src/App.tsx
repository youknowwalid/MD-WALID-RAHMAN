import React, { Suspense, lazy, useEffect } from 'react';
import { useSiteConfig } from './context/SiteConfigContext';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import { LazyMotion, domAnimation } from 'motion/react';

import Home from './components/Home';

// Everything except the home page is loaded on demand to keep the first load small.
const ProjectDetail = lazy(() => import('./components/ProjectDetail'));
const BlogDetail = lazy(() => import('./components/BlogDetail'));
const ArticlesPage = lazy(() => import('./components/ArticlesPage'));
const ServicesPage = lazy(() => import('./components/ServicesPage'));
const ServiceDetail = lazy(() => import('./components/ServiceDetail'));
const ProjectsPage = lazy(() => import('./components/ProjectsPage'));
const ProjectsHiddenPage = lazy(() => import('./components/ProjectsHiddenPage'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
const ResourcesPage = lazy(() => import('./components/ResourcesPage'));
const PolicyPage = lazy(() => import('./components/PolicyPage'));
const CheckoutPage = lazy(() => import('./components/CheckoutPage'));
const ThankYou = lazy(() => import('./components/ThankYou'));
const NotFound = lazy(() => import('./components/NotFound'));

// Where each history entry was scrolled to, so Back returns to the same spot.
const scrollPositions = new Map<string, number>();

/** Scrolls to the top on new pages, to the section named in the URL (e.g. /#contact),
    or back to where the visitor was when they return with the browser's Back/Forward. */
const ScrollManager = () => {
  const { pathname, hash, key } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);
  useEffect(() => {
    const save = () => { scrollPositions.set(key, window.scrollY); };
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [key]);
  // Light page background for every public page except the home page (which has its own) and the admin.
  useEffect(() => {
    const light = pathname !== '/' && !pathname.startsWith('/admin');
    document.documentElement.toggleAttribute('data-light', light);
  }, [pathname]);
  useEffect(() => {
    const saved = navType === 'POP' ? scrollPositions.get(key) : undefined;
    if (saved !== undefined) {
      // The page fills in over a moment, so wait until it is tall enough and has stopped growing.
      let stop = false;
      const cancel = () => { stop = true; };
      const events = ['wheel', 'touchstart', 'keydown'] as const;
      events.forEach((ev) => window.addEventListener(ev, cancel, { passive: true }));
      let lastHeight = -1;
      let steady = 0;
      let tries = 0;
      const timer = window.setInterval(() => {
        const height = document.documentElement.scrollHeight;
        steady = height === lastHeight ? steady + 1 : 0;
        lastHeight = height;
        const tallEnough = height - window.innerHeight >= saved;
        if (!stop && (tallEnough || tries > 40)) window.scrollTo(0, saved);
        if (stop || (tallEnough && steady >= 3) || ++tries > 60) {
          window.clearInterval(timer);
          events.forEach((ev) => window.removeEventListener(ev, cancel));
        }
      }, 50);
      return () => {
        window.clearInterval(timer);
        events.forEach((ev) => window.removeEventListener(ev, cancel));
      };
    }
    if (!hash) { window.scrollTo(0, 0); return; }
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(id);
      if (el || ++tries > 20) {
        window.clearInterval(timer);
        el?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [pathname, hash, key, navType]);
  return null;
};

/** A project page, or the "not available in your region" notice while the admin's projects switch is on. */
const ProjectRoute = () => {
  const { config } = useSiteConfig();
  return config.projectsHidden ? <ProjectsHiddenPage /> : <ProjectDetail />;
};

const Loading = () => (
  <div className="min-h-screen bg-bg-dark flex items-center justify-center" role="status" aria-label="Loading">
    <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin" />
  </div>
);

export default function App() {
  return (
    // Animations use the light "m" component with the standard feature set (about a third of the full library's size).
    <LazyMotion features={domAnimation} strict>
      <BrowserRouter>
        <ScrollManager />
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:projectId" element={<ProjectRoute />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/services/:slug" element={<ServiceDetail />} />
            <Route path="/articles" element={<ArticlesPage />} />
            <Route path="/blog" element={<Navigate to="/articles" replace />} />
            <Route path="/blog/:blogId" element={<BlogDetail />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/resources" element={<ResourcesPage />} />
            <Route path="/products" element={<ResourcesPage />} />
            <Route path="/checkout/:edition" element={<CheckoutPage />} />
            <Route path="/thank-you" element={<ThankYou />} />
            <Route path="/terms-of-service" element={<PolicyPage kind="termsOfService" />} />
            <Route path="/privacy-policy" element={<PolicyPage kind="privacyPolicy" />} />
            <Route path="/refund-policy" element={<PolicyPage kind="refundPolicy" />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </LazyMotion>
  );
}
