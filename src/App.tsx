import { HashRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useEffect, lazy, Suspense } from 'react';
import { MotionConfig } from 'framer-motion';
import { BASE_TRANSITION } from './utils/motion';
import { useProgressStore } from './stores/progressStore';
import { useIdlePreload } from './hooks/useIdlePreload';
import { Shell, Dashboard } from './pages/Dashboard';
import { Workspace } from './pages/Workspace';
import { PageTransition } from './components/layout/PageTransition';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TeacherClassroomBar } from './components/classroom/TeacherClassroomBar';
// Import thunks are shared between lazy() and the idle preloader so a
// preloaded chunk is already in the module cache when the route renders.
const loadHome = () => import('./pages/Home');
const loadUnitDetail = () => import('./pages/UnitDetail');
const loadLesson = () => import('./pages/Lesson');
const loadPhrasebook = () => import('./pages/Phrasebook');
const loadProfile = () => import('./pages/Profile');
const loadConversation = () => import('./pages/Conversation');
const loadSettings = () => import('./pages/Settings');
const loadNotebook = () => import('./pages/Notebook');
const loadReview = () => import('./pages/Review');
const loadFocus = () => import('./pages/Focus');
const loadAdaptiveTest = () => import('./pages/AdaptiveTest');
const loadExamHub = () => import('./pages/exam/ExamHub');
const loadReadingLibrary = () => import('./pages/ReadingLibrary');
const loadReadingExercise = () => import('./pages/exam/ReadingExercise');
const loadListeningExercise = () => import('./pages/exam/ListeningExercise');
const loadWritingExercise = () => import('./pages/exam/WritingExercise');
const loadSpeakingExercise = () => import('./pages/exam/SpeakingExercise');
const loadMockExam = () => import('./pages/exam/MockExam');
const loadClassroomConnect = () => import('./pages/classroom/Connect');
const loadClassroomAuth = () => import('./pages/classroom/Auth');
const loadClassesHome = () => import('./pages/classroom/ClassesHome');
const loadClassDetail = () => import('./pages/classroom/ClassDetail');
const loadContentEditor = () => import('./pages/classroom/ContentEditor');
const loadContentLibrary = () => import('./pages/classroom/ContentLibrary');
const loadAccountSettings = () => import('./pages/classroom/AccountSettings');
const loadAssignment = () => import('./pages/classroom/Assignment');
const loadAssignmentResults = () => import('./pages/classroom/AssignmentResults');
const loadStudentDetail = () => import('./pages/classroom/StudentDetail');
const loadQuestionBank = () => import('./pages/classroom/QuestionBank');

const Home = lazy(() => loadHome().then(m => ({ default: m.Home })));
const Focus = lazy(() => loadFocus().then(m => ({ default: m.Focus })));
const UnitDetail = lazy(() => loadUnitDetail().then(m => ({ default: m.UnitDetail })));
const Lesson = lazy(() => loadLesson().then(m => ({ default: m.Lesson })));
const Phrasebook = lazy(() => loadPhrasebook().then(m => ({ default: m.Phrasebook })));
const Profile = lazy(() => loadProfile().then(m => ({ default: m.Profile })));
const Conversation = lazy(() => loadConversation().then(m => ({ default: m.Conversation })));
const Settings = lazy(() => loadSettings().then(m => ({ default: m.Settings })));
const Notebook = lazy(() => loadNotebook().then(m => ({ default: m.Notebook })));
const Review = lazy(() => loadReview().then(m => ({ default: m.Review })));
const AdaptiveTest = lazy(() => loadAdaptiveTest().then(m => ({ default: m.AdaptiveTest })));
const ExamHub = lazy(() => loadExamHub().then(m => ({ default: m.ExamHub })));
const ReadingLibrary = lazy(() => loadReadingLibrary().then(m => ({ default: m.ReadingLibrary })));
const ReadingExercise = lazy(() => loadReadingExercise().then(m => ({ default: m.ReadingExercise })));
const ListeningExercise = lazy(() => loadListeningExercise().then(m => ({ default: m.ListeningExercise })));
const WritingExercise = lazy(() => loadWritingExercise().then(m => ({ default: m.WritingExercise })));
const SpeakingExercise = lazy(() => loadSpeakingExercise().then(m => ({ default: m.SpeakingExercise })));
const MockExam = lazy(() => loadMockExam().then(m => ({ default: m.MockExam })));
const Connect = lazy(() => loadClassroomConnect().then(m => ({ default: m.Connect })));
const ClassroomAuth = lazy(() => loadClassroomAuth().then(m => ({ default: m.ClassroomAuth })));
const ClassesHome = lazy(() => loadClassesHome().then(m => ({ default: m.ClassesHome })));
const ClassDetail = lazy(() => loadClassDetail().then(m => ({ default: m.ClassDetail })));
const ContentEditor = lazy(() => loadContentEditor().then(m => ({ default: m.ContentEditor })));
const ContentLibrary = lazy(() => loadContentLibrary().then(m => ({ default: m.ContentLibrary })));
const AccountSettings = lazy(() => loadAccountSettings().then(m => ({ default: m.AccountSettings })));
const Assignment = lazy(() => loadAssignment().then(m => ({ default: m.Assignment })));
const AssignmentResults = lazy(() => loadAssignmentResults().then(m => ({ default: m.AssignmentResults })));
const StudentDetail = lazy(() => loadStudentDetail().then(m => ({ default: m.StudentDetail })));
const QuestionBank = lazy(() => loadQuestionBank().then(m => ({ default: m.QuestionBank })));

// Likeliest next destinations first (Home/dashboard is the most common first hop
// from the landing front door, so warm it early).
const IDLE_PRELOAD_ORDER = [
  loadHome,
  loadUnitDetail,
  loadLesson,
  loadPhrasebook,
  loadReview,
  loadProfile,
  loadConversation,
  loadExamHub,
  loadSettings,
  loadClassesHome,
];

const ACCENT_HOVER: Record<string, string> = {
  '#E63946': '#cc2f3b',
  '#3B82F6': '#2563eb',
  '#8B5CF6': '#7c3aed',
  '#F59E0B': '#d97706',
  '#EC4899': '#db2777',
  '#0EA5E9': '#0284c7',
};

// Focus mode uses a full-bleed layout.
function AmbientRoutes() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<div role="status" className="p-8 text-center text-secondary">Loading…</div>}>
        <Routes>
          <Route path="/focus" element={<Focus />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <ErrorBoundary>
      <Suspense fallback={<div role="status" className="p-8 text-center text-secondary">Loading…</div>}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/workspace/*" element={<Workspace />} />
          <Route path="/learn" element={<PageTransition keyProp="/learn"><Home /></PageTransition>} />
          <Route path="/unit/:slug" element={<PageTransition keyProp="unit"><UnitDetail /></PageTransition>} />
          <Route path="/unit/:slug/lesson/:lessonId" element={<PageTransition keyProp="lesson"><Lesson /></PageTransition>} />
          <Route path="/phrasebook" element={<PageTransition keyProp="phrasebook"><Phrasebook /></PageTransition>} />
          <Route path="/converse" element={<PageTransition keyProp="converse"><Conversation /></PageTransition>} />
          <Route path="/test" element={<PageTransition keyProp="test"><AdaptiveTest /></PageTransition>} />
          <Route path="/exam" element={<PageTransition keyProp="exam"><ExamHub /></PageTransition>} />
          <Route path="/reading/:documentId?" element={<ReadingLibrary />} />
          <Route path="/exam/reading/:docId" element={<PageTransition keyProp="exam-reading"><ReadingExercise /></PageTransition>} />
          <Route path="/exam/listening/:docId" element={<PageTransition keyProp="exam-listening"><ListeningExercise /></PageTransition>} />
          <Route path="/exam/writing/:taskId" element={<PageTransition keyProp="exam-writing"><WritingExercise /></PageTransition>} />
          <Route path="/exam/speaking/:taskId" element={<PageTransition keyProp="exam-speaking"><SpeakingExercise /></PageTransition>} />
          <Route path="/exam/mock" element={<PageTransition keyProp="exam-mock"><MockExam /></PageTransition>} />
          <Route path="/classes/connect" element={<PageTransition keyProp="classes-connect"><Connect /></PageTransition>} />
          <Route path="/classes/auth" element={<PageTransition keyProp="classes-auth"><ClassroomAuth /></PageTransition>} />
          <Route path="/classes/account" element={<PageTransition keyProp="classes-account"><AccountSettings /></PageTransition>} />
          <Route path="/classes/content" element={<PageTransition keyProp="content-library"><ContentLibrary /></PageTransition>} />
          <Route path="/classes/content/new" element={<PageTransition keyProp="content-new"><ContentEditor /></PageTransition>} />
          <Route path="/classes/content/:contentId/edit" element={<PageTransition keyProp="content-edit"><ContentEditor /></PageTransition>} />
          <Route path="/classes/assignment/:assignmentId" element={<PageTransition keyProp="assignment"><Assignment /></PageTransition>} />
          <Route path="/classes/:classId/assignments/:assignmentId/results" element={<PageTransition keyProp="assignment-results"><AssignmentResults /></PageTransition>} />
          <Route path="/classes/bank" element={<PageTransition keyProp="question-bank"><QuestionBank /></PageTransition>} />
          <Route path="/classes/:classId/students/:studentId" element={<PageTransition keyProp="student-detail"><StudentDetail /></PageTransition>} />
          <Route path="/classes/:classId" element={<PageTransition keyProp="class-detail"><ClassDetail /></PageTransition>} />
          <Route path="/classes" element={<PageTransition keyProp="classes"><ClassesHome /></PageTransition>} />
          <Route path="/profile" element={<PageTransition keyProp="profile"><Profile /></PageTransition>} />
          <Route path="/settings" element={<PageTransition keyProp="settings"><Settings /></PageTransition>} />
          <Route path="/notebook" element={<PageTransition keyProp="notebook"><Notebook /></PageTransition>} />
          <Route path="/review" element={<PageTransition keyProp="review"><Review /></PageTransition>} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

const StudentSetup = lazy(() => import('./pages/classroom/StudentSetup').then(m => ({ default: m.StudentSetup })));

function AppContent() {
  const darkMode = useProgressStore(s => s.darkMode);
  const accentColor = useProgressStore(s => s.accentColor);
  const reducedGpu = useProgressStore(s => s.reducedGpu);
  const { pathname } = useLocation();

  // Ambient full-bleed surfaces hide the app chrome and the padded layout.
  const isAmbient = pathname === '/focus';

  // After a few seconds of inactivity, warm the remaining route chunks
  useIdlePreload(IDLE_PRELOAD_ORDER);

  // Dismiss the HTML loading screen once the app shell is mounted
  useEffect(() => {
    (window as unknown as { __bootReady?: () => void }).__bootReady?.();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentColor === '#E63946' ? '#c54030' : accentColor);
    document.documentElement.style.setProperty('--accent-hover', ACCENT_HOVER[accentColor] ?? accentColor);
  }, [accentColor]);

  if (pathname === '/classes/setup') return <Suspense fallback={null}><StudentSetup /></Suspense>;

  // Ambient pages get a bare, chrome-less shell; everything else gets the app
  // chrome (nav + padded main) with the animated route transitions.
  return (
    <MotionConfig reducedMotion={reducedGpu ? 'always' : 'user'} transition={BASE_TRANSITION}>
      {isAmbient ? (
        <div className="min-h-screen" style={{ backgroundColor: 'var(--bg)' }}>
          <AmbientRoutes />
        </div>
      ) : (
        <div className="min-h-screen" style={{ backgroundColor: 'var(--bg)' }}>
          <Shell>
            <main className={reducedGpu ? 'pb-16 sm:pb-0' : 'pb-28 sm:pb-0'}>
              <TeacherClassroomBar />
              <AnimatedRoutes />
            </main>
          </Shell>
        </div>
      )}
    </MotionConfig>
  );
}

export default function App() {
  return (
    <HashRouter future={{ v7_startTransition: true }}>
      <AppContent />
    </HashRouter>
  );
}
