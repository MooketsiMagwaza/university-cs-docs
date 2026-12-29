import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';

// 1. Import your custom components
import { SafeImage } from './visuals/safe-image';
import { Quiz } from './interactive/quiz';
import { QuizRef } from './interactive/quiz-ref';
import { PracticeRef } from './interactive/practice-ref';
import { Columns, Column } from './layouts/columns';
import { ComparisonTable } from './layouts/comparison-table';
import { PresetCard } from './callouts/preset-card';
import { HighlightCard } from './callouts/highlight-card';
import { Checklist } from './callouts/checklist';
import { MathEnv } from './math/math-env';
import { EquationBreakdown, Equation, Term, TermGrid } from './math/equation-breakdown';
import { FormulaBlock } from './math/formula-block';
import { CaseAnalysis, Case } from './math/case-analysis';
import { Step, StepByStep, StepByStepTitle, StepTitle, Steps } from './interactive/step-by-step';
import { KeyTerm } from './learning/key-term';
import { CheckQuestion, CheckQuestions } from './learning/check-questions';
import { CommandWords, DecodeQuestion } from './learning/decoding';
import { InteractiveStepper, StepperStep } from './interactive/interactive-stepper';
import { Flashcard } from './interactive/flashcard';
import { GraphViewer } from './visuals/graph-viewer';
import { SiteDiagram } from './visuals/site-diagram';
import { Card } from './callouts/card';
import { MdxPre } from './interactive/mdx-pre';
// The large interactive components are loaded by the pages that use them (components/interactive/lazy.tsx).
import {
  BinarySearchStory, BubbleSortStory, CodePlayground, CodeTryIt, CountingCalculator, DistributionExplorer, HaskellPlayground,
  HaskellTryIt, InsertionSortStory, JavaPlayground, JavaTryIt, LinearSearchStory, MemoryDiagram, MergeComplexityFigure,
  MergeFrontWorkbench, MergeRecursionExplorer, MergeSortStory, PackageBuildStory, PackageFolderStory, PackageImportStory,
  ProbabilityTree, RegressionPlot, ResourceHub, SelectionSortStory, Simulation, VennDiagram, Visualise,
} from './interactive/lazy';
import { PredictReveal } from './interactive/predict-reveal';
import { ConceptFrame, FrameBox } from './learning/concept-frame';
import { TraceTable } from './learning/trace-table';
import { SvgFigure } from './visuals/svg-figure';
import { MathClip } from './visuals/math-clip';


import { Callout } from './callouts/callout';
import { Tabs, Tab } from 'fumadocs-ui/components/tabs';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { Steps as FumaSteps, Step as FumaStep } from 'fumadocs-ui/components/steps';

import { ExamQuestion, SubQuestion } from './interactive/exam-question';
import { FlashcardDeck } from './interactive/flashcard-deck';

import { ExcalidrawCanvas } from './interactive/excalidraw-canvas';

import { ResourceCard, ResourceGrid } from './interactive/resource-card';
import { TopicNotesFlow } from './learning/topic-notes-flow';
import { PomodoroTimer, TimerSummary } from './learning/study-tools';
import { DocsWelcome, StudyWorkspaceHeader } from './learning/docs-entry-panels';
import { SemesterWorkInProgress } from './learning/semester-status';
import { ChapterQuestions, ChapterReview } from './learning/chapter-study-pages';
import { CourseChapterIndex } from './learning/course-chapter-index';
import { LessonIntroduction, LearningObjectives, Prerequisites } from './learning/lesson-introduction';
import { CommonMistake, ConceptBlock, RecognitionStrategy, TheoremBlock } from './learning/concept-block';
import { WorkedExample, WorkedExampleSet } from './learning/worked-example';
import { LessonConnection, LessonSummary, MethodSteps, PracticeCheckpoint } from './learning/lesson-flow';
import { CalculusDiagram, Mat221CourseVideo, Mat221ExamPractice, Mat221FormulaSheet, Mat221QuestionBank } from '@/features/courses/mat221/components';
import { Mat221SourceCourseOverview, Mat221SourceExamPracticePage, Mat221SourceQuestionsPage, Mat221SourceQuizPage, Mat221SourceReviewPage } from '@/features/courses/mat221/compat/source-pages';
import { Mat221SourceFormulaSheet, Mat221SourceResources } from '@/features/courses/mat221/compat/source-tools';


export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    // Every fenced code block is a code window.
    pre: MdxPre,

    // 2. Register them globally
    SafeImage,
    Quiz,
    QuizRef,
    PracticeRef,
    Columns,
    Column,
    ComparisonTable,
    PresetCard,
    HighlightCard,
    Checklist,
    MathEnv,
    EquationBreakdown,
    Equation,
    Term,
    TermGrid,
    FormulaBlock,
    CaseAnalysis,
    Case,
    KeyTerm,
    Steps,
    CheckQuestions,
    CheckQuestion,
    CommandWords,
    DecodeQuestion,
    StepByStep,
    Step,
    StepByStepTitle,
    StepTitle,
    InteractiveStepper,
    StepperStep,
    Flashcard,
    GraphViewer,
    SiteDiagram,
    Callout,
    Tabs,
    Tab,
    Accordion,
    Accordions,
    FumaSteps,
    FumaStep,
    Card,
    ResourceHub,
    HaskellPlayground,
    HaskellTryIt,
    CodePlayground,
    CodeTryIt,
    JavaPlayground,
    JavaTryIt,
    InsertionSortStory,
    LinearSearchStory,
    BinarySearchStory,
    BubbleSortStory,
    SelectionSortStory,
    MergeSortStory,
    MergeFrontWorkbench,
    MergeRecursionExplorer,
    MergeComplexityFigure,
    PackageImportStory,
    PackageFolderStory,
    PackageBuildStory,
    DistributionExplorer,
    Simulation,
    VennDiagram,
    ProbabilityTree,
    CountingCalculator,
    Visualise,
    PredictReveal,
    RegressionPlot,
    MemoryDiagram,
    ConceptFrame,
    FrameBox,
    TraceTable,
    SvgFigure,
    MathClip,
    ExamQuestion,
    SubQuestion,
    FlashcardDeck,
    ExcalidrawCanvas,
    ResourceCard, 
    ResourceGrid,
    TopicNotesFlow,
    PomodoroTimer,
    TimerSummary,
    DocsWelcome,
    StudyWorkspaceHeader,
    SemesterWorkInProgress,
    ChapterReview,
    ChapterQuestions,
    CourseChapterIndex,
    LessonIntroduction,
    LearningObjectives,
    Prerequisites,
    ConceptBlock,
    TheoremBlock,
    RecognitionStrategy,
    CommonMistake,
    WorkedExample,
    WorkedExampleSet,
    MethodSteps,
    PracticeCheckpoint,
    LessonSummary,
    LessonConnection,
    CalculusDiagram,
    Mat221FormulaSheet,
    Mat221CourseVideo,
    Mat221QuestionBank,
    Mat221ExamPractice,
    Mat221SourceCourseOverview,
    Mat221SourceQuestionsPage,
    Mat221SourceQuizPage,
    Mat221SourceReviewPage,
    Mat221SourceExamPracticePage,
    Mat221SourceFormulaSheet,
    Mat221SourceResources,
    
    // Allow any other passed components to override
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
