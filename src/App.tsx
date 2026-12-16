import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SkeletonCard } from './components/States'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ToastHost } from './components/Toast'
import { AdminLayout, MerchantLayout, PublicLayout, UserLayout } from './layout/AppLayouts'

/* 用户端 P0 */
const EntryPage = lazy(() => import('./pages/EntryPage'))
const UserHomePage = lazy(() => import('./pages/UserHomePage'))
const ScanPage = lazy(() => import('./pages/ScanPage'))
const ScanReviewPage = lazy(() => import('./pages/ScanReviewPage'))
const ResultPage = lazy(() => import('./pages/ResultPage'))
const ProductsPage = lazy(() => import('./pages/ProductsPage'))
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'))
const PublicPage = lazy(() => import('./pages/PublicPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const KitPage = lazy(() => import('./pages/KitPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

/* 用户端 P1 / P2 */
const IngredientsPage = lazy(() => import('./pages/user/IngredientsPage'))
const IngredientDetailPage = lazy(() => import('./pages/user/IngredientDetailPage'))
const AdditivesPage = lazy(() => import('./pages/user/AdditivesPage'))
const ClaimsPage = lazy(() => import('./pages/user/ClaimsPage'))
const StandardsPage = lazy(() => import('./pages/user/StandardsPage'))
const TopicsPage = lazy(() => import('./pages/user/TopicsPage'))
const TopicPage = lazy(() => import('./pages/user/TopicPage'))
const TranslatePage = lazy(() => import('./pages/user/TranslatePage'))
const MythsPage = lazy(() => import('./pages/user/MythsPage'))
const ShelfLifePage = lazy(() => import('./pages/user/ShelfLifePage'))
const FoodsPage = lazy(() => import('./pages/user/FoodsPage'))
const RankingsPage = lazy(() => import('./pages/user/RankingsPage'))
const ExchangePage = lazy(() => import('./pages/user/ExchangePage'))
const EnergyRatioPage = lazy(() => import('./pages/user/EnergyRatioPage'))
const ToolsPage = lazy(() => import('./pages/user/ToolsPage'))
const NutritionPage = lazy(() => import('./pages/user/NutritionPage'))
const ComparePage = lazy(() => import('./pages/user/ComparePage'))
const IntakePage = lazy(() => import('./pages/user/IntakePage'))
const ListsPage = lazy(() => import('./pages/user/ListsPage'))
const HistoryPage = lazy(() => import('./pages/user/HistoryPage'))
const ChangesPage = lazy(() => import('./pages/user/ChangesPage'))
const ContributePage = lazy(() => import('./pages/user/ContributePage'))
const CommunityPage = lazy(() => import('./pages/user/CommunityPage'))
const AskPage = lazy(() => import('./pages/user/AskPage'))
const MePage = lazy(() => import('./pages/user/MePage'))
const SharePage = lazy(() => import('./pages/user/SharePage'))
const BarcodePage = lazy(() => import('./pages/user/BarcodePage'))
const SchoolPage = lazy(() => import('./pages/user/SchoolPage'))
const ProfilePage = lazy(() => import('./pages/user/ProfilePage'))
const FavoritesPage = lazy(() => import('./pages/user/FavoritesPage'))
const AnalysisPage = lazy(() => import('./pages/user/AnalysisPage'))
const DiaryPage = lazy(() => import('./pages/user/DiaryPage'))
const WeightPage = lazy(() => import('./pages/user/WeightPage'))
const GoalsPage = lazy(() => import('./pages/user/GoalsPage'))
const CookPage = lazy(() => import('./pages/user/CookPage'))
const QuizPage = lazy(() => import('./pages/user/QuizPage'))
const SearchPage = lazy(() => import('./pages/user/SearchPage'))
const ShopsPage = lazy(() => import('./pages/user/ShopsPage'))
const AiHubPage = lazy(() => import('./pages/user/AiHubPage'))

/* 商家端 */
const OnboardPage = lazy(() => import('./pages/merchant/OnboardPage'))
const WorkbenchPage = lazy(() => import('./pages/merchant/WorkbenchPage'))
const MerchantProductsPage = lazy(() => import('./pages/merchant/ProductsPage'))
const ProductNewPage = lazy(() => import('./pages/merchant/ProductNewPage'))
const CheckClaimPage = lazy(() => import('./pages/merchant/CheckClaimPage'))
const CheckLabelPage = lazy(() => import('./pages/merchant/CheckLabelPage'))
const CheckIngredientsPage = lazy(() => import('./pages/merchant/CheckIngredientsPage'))
const CheckNutritionPage = lazy(() => import('./pages/merchant/CheckNutritionPage'))
const FixesPage = lazy(() => import('./pages/merchant/FixesPage'))
const MerchantPublicPage = lazy(() => import('./pages/merchant/MerchantPublicPage'))
const QrKitPage = lazy(() => import('./pages/merchant/QrKitPage'))
const LabelStudioPage = lazy(() => import('./pages/merchant/LabelStudioPage'))
const NutritionLabelPage = lazy(() => import('./pages/merchant/NutritionLabelPage'))
const MerchantHistoryPage = lazy(() => import('./pages/merchant/HistoryPage'))
const LibraryPage = lazy(() => import('./pages/merchant/LibraryPage'))
const FeedbackPage = lazy(() => import('./pages/merchant/FeedbackPage'))
const TrendsPage = lazy(() => import('./pages/merchant/TrendsPage'))
const StandardWatchPage = lazy(() => import('./pages/merchant/StandardWatchPage'))
const ExportPage = lazy(() => import('./pages/merchant/ExportPage'))
const ImportPage = lazy(() => import('./pages/merchant/ImportPage'))

/* 复核台 */
const AdminQueuePage = lazy(() => import('./pages/admin/QueuePage'))
const AdminReviewPage = lazy(() => import('./pages/admin/ReviewPage'))
const AdminRulesPage = lazy(() => import('./pages/admin/RulesPage'))
const AdminStandardsPage = lazy(() => import('./pages/admin/StandardsPage'))
const AdminQualityPage = lazy(() => import('./pages/admin/QualityPage'))
const AdminImportPage = lazy(() => import('./pages/admin/ImportPage'))

function Fallback() {
  return (
    <div className="stack" aria-busy="true" aria-live="polite">
      <SkeletonCard lines={4} />
      <SkeletonCard lines={3} />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastHost />
      <ErrorBoundary>
        <Suspense fallback={<Fallback />}>
        <Routes>
          <Route element={<UserLayout />}>
            <Route path="/" element={<EntryPage />} />
            <Route path="/home" element={<UserHomePage />} />
            <Route path="/scan" element={<ScanPage />} />
            <Route path="/scan/review" element={<ScanReviewPage />} />
            <Route path="/scan/barcode" element={<BarcodePage />} />
            <Route path="/result/:id" element={<ResultPage />} />
            <Route path="/result" element={<ResultPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
            <Route path="/products/:id/nutrition" element={<NutritionPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/kit" element={<KitPage />} />

            <Route path="/ingredients" element={<IngredientsPage />} />
            <Route path="/ingredients/:slug" element={<IngredientDetailPage />} />
            <Route path="/additives" element={<AdditivesPage />} />
            <Route path="/claims" element={<ClaimsPage />} />
            <Route path="/standards" element={<StandardsPage />} />
            <Route path="/topics" element={<TopicsPage />} />
            <Route path="/topics/:slug" element={<TopicPage />} />
            <Route path="/translate" element={<TranslatePage />} />
            <Route path="/myths" element={<MythsPage />} />
            <Route path="/shelf-life" element={<ShelfLifePage />} />
            <Route path="/foods" element={<FoodsPage />} />
            <Route path="/rankings" element={<RankingsPage />} />
            <Route path="/exchange" element={<ExchangePage />} />
            <Route path="/energy-ratio" element={<EnergyRatioPage />} />
            <Route path="/tools" element={<ToolsPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/intake" element={<IntakePage />} />
            <Route path="/lists" element={<ListsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/changes" element={<ChangesPage />} />
            <Route path="/contribute" element={<ContributePage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/ask" element={<AskPage />} />
            <Route path="/me" element={<MePage />} />
            <Route path="/share" element={<SharePage />} />
            <Route path="/school" element={<SchoolPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/favorites" element={<FavoritesPage />} />
            <Route path="/analysis" element={<AnalysisPage />} />
            <Route path="/diary" element={<DiaryPage />} />
            <Route path="/weight" element={<WeightPage />} />
            <Route path="/goals" element={<GoalsPage />} />
            <Route path="/cook" element={<CookPage />} />
            <Route path="/quiz" element={<QuizPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/shops" element={<ShopsPage />} />
            <Route path="/ai" element={<AiHubPage />} />

            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route element={<PublicLayout />}>
            <Route path="/m" element={<PublicPage />} />
          </Route>

          <Route element={<MerchantLayout />}>
            <Route path="/merchant/onboard" element={<OnboardPage />} />
            <Route path="/merchant" element={<WorkbenchPage />} />
            <Route path="/merchant/products" element={<MerchantProductsPage />} />
            <Route path="/merchant/products/new" element={<ProductNewPage />} />
            <Route path="/merchant/check/claim" element={<CheckClaimPage />} />
            <Route path="/merchant/check/label" element={<CheckLabelPage />} />
            <Route path="/merchant/check/ingredients" element={<CheckIngredientsPage />} />
            <Route path="/merchant/check/nutrition" element={<CheckNutritionPage />} />
            <Route path="/merchant/fixes" element={<FixesPage />} />
            <Route path="/merchant/public" element={<MerchantPublicPage />} />
            <Route path="/merchant/qr-kit" element={<QrKitPage />} />
            <Route path="/merchant/label-studio" element={<LabelStudioPage />} />
            <Route path="/merchant/nutrition-label" element={<NutritionLabelPage />} />
            <Route path="/merchant/history" element={<MerchantHistoryPage />} />
            <Route path="/merchant/library" element={<LibraryPage />} />
            <Route path="/merchant/feedback" element={<FeedbackPage />} />
            <Route path="/merchant/trends" element={<TrendsPage />} />
            <Route path="/merchant/standard-watch" element={<StandardWatchPage />} />
            <Route path="/merchant/export" element={<ExportPage />} />
            <Route path="/merchant/import" element={<ImportPage />} />
            <Route path="/merchant/*" element={<NotFoundPage />} />
          </Route>

          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<AdminQueuePage />} />
            <Route path="/admin/review/:id" element={<AdminReviewPage />} />
            <Route path="/admin/rules" element={<AdminRulesPage />} />
            <Route path="/admin/standards" element={<AdminStandardsPage />} />
            <Route path="/admin/quality" element={<AdminQualityPage />} />
            <Route path="/admin/import" element={<AdminImportPage />} />
            <Route path="/admin/*" element={<NotFoundPage />} />
          </Route>
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  )
}
