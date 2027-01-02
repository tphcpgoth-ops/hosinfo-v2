<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\AppsController;
use App\Http\Controllers\InvoiceController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\HospitalController;
use App\Http\Controllers\ECommerceController;
use App\Http\Controllers\PagesController;
use App\Http\Controllers\ErrorController;
use App\Http\Controllers\UIController;
use App\Http\Controllers\ExtendedUIController;
use App\Http\Controllers\IconsController;
use App\Http\Controllers\ChartsController;
use App\Http\Controllers\FormsController;
use App\Http\Controllers\TablesController;
use App\Http\Controllers\MapsController;
use App\Http\Controllers\LayoutsController;

// custom controller
use App\Http\Controllers\KpiController;
use App\Http\Controllers\HosinfoController;
use App\Http\Controllers\WebboardController;
use Inertia\Inertia;

require __DIR__ . '/auth.php';


Route::get('/v', function () {
    return '1.0.5';
});

// LINE Login OAuth 2.0 & หน้าลงทะเบียนผูกบัญชีสมาชิกผ่าน QR Code (ทำงานโดยไม่ต้องเปิดรับ Webhook)
Route::get('/auth/line/redirect', [\App\Http\Controllers\Auth\LineLoginController::class, 'redirect'])->name('line.oauth.redirect');
Route::get('/auth/line/pair/{code}', [\App\Http\Controllers\Auth\LineLoginController::class, 'pairByQr'])->name('line.oauth.pair');
Route::get('/auth/line/callback', [\App\Http\Controllers\Auth\LineLoginController::class, 'callback'])->name('line.oauth.callback');
Route::get('/line-oa/register', [\App\Http\Controllers\LineOaRegistrationController::class, 'showForm'])->name('line-oa.register');
Route::post('/line-oa/register', [\App\Http\Controllers\LineOaRegistrationController::class, 'submit'])->name('line-oa.register.submit');

Route::get('/', [DashboardController::class, 'index'])->name('dashboard');
Route::get('/hosinfo', [HosinfoController::class, 'index'])->name('hosinfo');
Route::get('/hosinfo/appointments', [HosinfoController::class, 'appointments'])->name('hosinfo.appointments');
Route::get('/hosinfo/opd', [HosinfoController::class, 'opd'])->name('hosinfo.opd');
Route::get('/hosinfo/ipd', [HosinfoController::class, 'ipd'])->name('hosinfo.ipd');
Route::get('/hosinfo/refer', [HosinfoController::class, 'refer'])->name('hosinfo.refer');
Route::get('/hosinfo/dent', [HosinfoController::class, 'dent'])->name('hosinfo.dent');
Route::get('/hosinfo/ppt', [HosinfoController::class, 'ppt'])->name('hosinfo.ppt');
Route::get('/hosinfo/er', [HosinfoController::class, 'er'])->name('hosinfo.er');
Route::get('/hosinfo/or', [HosinfoController::class, 'or'])->name('hosinfo.or');
Route::get('/hosinfo/cd', [HosinfoController::class, 'cd'])->name('hosinfo.cd');
Route::get('/hosinfo/ncd', [HosinfoController::class, 'ncd'])->name('hosinfo.ncd');
Route::get('/hosinfo/pts', [HosinfoController::class, 'pts'])->name('hosinfo.pts');
Route::get('/hosinfo/xray', [HosinfoController::class, 'xray'])->name('hosinfo.xray');
Route::get('/hosinfo/lab', [HosinfoController::class, 'lab'])->name('hosinfo.lab');
Route::get('/hosinfo/pcc', [HosinfoController::class, 'pcc'])->name('hosinfo.pcc');
Route::get('/hosinfo/drug', [HosinfoController::class, 'drug'])->name('hosinfo.drug');
Route::get('/hosinfo/psy', [HosinfoController::class, 'psy'])->name('hosinfo.psy');
Route::get('/hosinfo/last-update', [HosinfoController::class, 'lastUpdate'])->name('hosinfo.last-update');


Route::middleware(['auth', 'verified'])->group(function () {

    // ระบบ Live IPD Bed Monitor & ตั้งค่าแจ้งเตือนตึกผู้ป่วยใน (ต้อง Login เจ้าหน้าที่ก่อนเสมอ)
    Route::prefix('hosinfo/ipd/monitor')->name('hosinfo.ipd.monitor.')->group(function () {
        Route::get('/config', [\App\Http\Controllers\IpdBedMonitorController::class, 'getConfig'])->name('config');
        Route::post('/ack', [\App\Http\Controllers\IpdBedMonitorController::class, 'acknowledgeAlert'])->name('ack');
        Route::post('/line-notify', [\App\Http\Controllers\IpdBedMonitorController::class, 'dispatchLineAlerts'])->name('line-notify');

        // เฉพาะสิทธิ์ Admin / Head (ตรวจสอบสิทธิ์ใน Controller)
        Route::post('/settings', [\App\Http\Controllers\IpdBedMonitorController::class, 'saveSettings'])->name('settings.save');
        Route::post('/line-test', [\App\Http\Controllers\IpdBedMonitorController::class, 'testLineAlert'])->name('line-test');
        Route::post('/rules', [\App\Http\Controllers\IpdBedMonitorController::class, 'storeRule'])->name('rules.store');
        Route::put('/rules/{id}', [\App\Http\Controllers\IpdBedMonitorController::class, 'updateRule'])->whereNumber('id')->name('rules.update');
        Route::post('/rules/{id}/toggle', [\App\Http\Controllers\IpdBedMonitorController::class, 'toggleRule'])->whereNumber('id')->name('rules.toggle');
        Route::delete('/rules/{id}', [\App\Http\Controllers\IpdBedMonitorController::class, 'destroyRule'])->whereNumber('id')->name('rules.destroy');
        Route::post('/rules/reset', [\App\Http\Controllers\IpdBedMonitorController::class, 'resetWardRules'])->name('rules.reset');
    });


    Route::get('/kpis/summary', [KpiController::class, 'summary'])->name('kpi-summary');
    Route::get('/kpis', [KpiController::class, 'kpis']);
    Route::get('/kpis/monitoring', [KpiController::class, 'monitoring']);
    Route::get('/kpis/add', [KpiController::class, 'kpisAdd']);
    Route::post('/kpis/store', [KpiController::class, 'kpisStore']);
    Route::get('/kpis/generate-code', [KpiController::class, 'generateCode']);
    Route::get('/kpis/details', [KpiController::class, 'kpisDetails']);
    Route::get('/kpis/{id}/edit', [KpiController::class, 'kpisEdit']);
    Route::put('/kpis/{id}', [KpiController::class, 'kpisUpdate']);
    Route::delete('/kpis/{id}', [KpiController::class, 'kpisDestroy']);
    Route::put('/kpis/{id}/monthly', [KpiController::class, 'updateMonthlyData']);
    Route::post('/kpis/{id}/copy', [KpiController::class, 'kpisCopy'])->name('kpis.copy');

    // กระดานข่าวถามตอบและแจ้งปัญหา (Q&A Webboard)
    Route::post('/webboard/store', [WebboardController::class, 'store'])->name('webboard.store');
    Route::post('/webboard/{id}/answer', [WebboardController::class, 'answer'])->name('webboard.answer');
    Route::delete('/webboard/{id}', [WebboardController::class, 'destroy'])->name('webboard.destroy');

    Route::get('/users/profile', [\App\Http\Controllers\UserController::class, 'profile'])->name('users.profile');
    Route::post('/users/profile/avatar', [\App\Http\Controllers\UserController::class, 'updateAvatar'])->name('users.avatar');
    Route::post('/users/profile/signature/{id?}', [\App\Http\Controllers\UserController::class, 'updateSignature'])->whereNumber('id')->name('users.signature.update');
    Route::post('/users/profile/signature-delete/{id?}', [\App\Http\Controllers\UserController::class, 'deleteSignature'])->whereNumber('id')->name('users.signature.delete');
    Route::post('/users/line/generate-qr', [\App\Http\Controllers\UserController::class, 'generateLineLinkQr'])->name('users.line.generate-qr');
    Route::get('/users/line/check-status', [\App\Http\Controllers\UserController::class, 'checkLineLinkStatus'])->name('users.line.check-status');
    Route::post('/users/line/unlink/{id?}', [\App\Http\Controllers\UserController::class, 'unlinkLineAccount'])->name('users.line.unlink');
    Route::get('/users/line-oa-settings', [\App\Http\Controllers\UserController::class, 'lineOaSettings'])->name('users.line.settings');
    Route::resource('users', \App\Http\Controllers\UserController::class);

    Route::middleware(['admin'])->group(function () {
        // admin-only routes
        Route::resource('departments', \App\Http\Controllers\DepartmentController::class);

        // End user reports management (Admin only)
        Route::get('/end-user-reports/create', [ReportController::class, 'create'])->name('end-user-reports.create');
        Route::post('/end-user-reports', [ReportController::class, 'store'])->name('end-user-reports.store');
        Route::post('/end-user-reports/test-query', [ReportController::class, 'testQuery'])->name('end-user-reports.test-query');
        Route::get('/end-user-reports/{id}/edit', [ReportController::class, 'edit'])->name('end-user-reports.edit');
        Route::put('/end-user-reports/{id}', [ReportController::class, 'update'])->name('end-user-reports.update');
        Route::delete('/end-user-reports/{id}', [ReportController::class, 'destroy'])->name('end-user-reports.destroy');
    });

    // Hepatitis Screening
    Route::get('hepatitis/summary', [\App\Http\Controllers\HepatitisScreeningController::class, 'summary'])->name('hepatitis.summary');
    Route::post('hepatitis/import', [\App\Http\Controllers\HepatitisScreeningController::class, 'import'])->name('hepatitis.import');
    Route::resource('hepatitis', \App\Http\Controllers\HepatitisScreeningController::class);
    Route::get('/stats/opd', [\App\Http\Controllers\StatController::class, 'opd']);
    Route::get('/end-user-reports', [ReportController::class, 'index'])->name('end-user-reports.index');
    Route::get('/end-user-reports/master-filters', [ReportController::class, 'getMasterFilters'])->name('end-user-reports.master-filters');
    Route::get('/end-user-reports/{id}/view', [ReportController::class, 'viewReport'])->name('end-user-reports.view');
    Route::post('/end-user-reports/{id}/execute', [ReportController::class, 'executeReport'])->name('end-user-reports.execute');

    // HOSxP Data Enrichment via Excel/CSV
    Route::get('/tools/hosxp-data-enrichment', [\App\Http\Controllers\DataEnrichmentController::class, 'index'])->name('tools.hosxp-data-enrichment');
    Route::post('/tools/hosxp-data-enrichment/lookup', [\App\Http\Controllers\DataEnrichmentController::class, 'lookup'])->name('tools.hosxp-data-enrichment.lookup');

    // บันทึกการโทรติดตามผู้ป่วยหลังจำหน่าย (Post-Discharge Telephone Follow-up)
    Route::get('/discharge-followups/discharged-patients', [\App\Http\Controllers\DischargeFollowupController::class, 'dischargedPatients'])->name('discharge-followups.discharged-patients');
    Route::post('/discharge-followups/lookup-patient', [\App\Http\Controllers\DischargeFollowupController::class, 'lookupPatient'])->name('discharge-followups.lookup-patient');
    Route::resource('discharge-followups', \App\Http\Controllers\DischargeFollowupController::class);

    // ระบบรับงานและจัดการคิวงานโสตศิลป์ (AV & Media Service System + LINE OA)
    Route::prefix('media-jobs')->name('media-jobs.')->group(function () {
        Route::get('/', [\App\Http\Controllers\MediaJobController::class, 'index'])->name('index');
        Route::get('/create', [\App\Http\Controllers\MediaJobController::class, 'create'])->name('create');
        Route::post('/', [\App\Http\Controllers\MediaJobController::class, 'store'])->name('store');
        Route::get('/queue', [\App\Http\Controllers\MediaJobController::class, 'queue'])->name('queue');
        Route::post('/queue/reorder', [\App\Http\Controllers\MediaJobController::class, 'reorderQueue'])->name('queue.reorder');
        Route::get('/dashboard', [\App\Http\Controllers\MediaJobController::class, 'dashboard'])->name('dashboard');

        // LINE OA Account Linking & Admin Settings
        Route::post('/line/generate-code', [\App\Http\Controllers\MediaJobController::class, 'generateLineLinkCode'])->name('line.generate-code');
        Route::get('/line/check-status', [\App\Http\Controllers\MediaJobController::class, 'checkLineLinkStatus'])->name('line.check-status');
        Route::post('/line/unlink', [\App\Http\Controllers\MediaJobController::class, 'unlinkLineAccount'])->name('line.unlink');
        Route::get('/line-settings', [\App\Http\Controllers\MediaJobController::class, 'lineSettings'])->name('line.settings');
        Route::post('/line-settings', [\App\Http\Controllers\MediaJobController::class, 'saveLineSettings'])->name('line.settings.save');
        Route::post('/line-settings/test', [\App\Http\Controllers\MediaJobController::class, 'testLinePush'])->name('line.settings.test');

        // Single Job Actions
        Route::get('/{id}', [\App\Http\Controllers\MediaJobController::class, 'show'])->whereNumber('id')->name('show');
        Route::get('/{id}/print', [\App\Http\Controllers\MediaJobController::class, 'printSummary'])->whereNumber('id')->name('print');
        Route::post('/{id}/accept-queue', [\App\Http\Controllers\MediaJobController::class, 'acceptIntoQueue'])->whereNumber('id')->name('accept-queue');
        Route::post('/{id}/status', [\App\Http\Controllers\MediaJobController::class, 'updateStatus'])->whereNumber('id')->name('status');
        Route::post('/{id}/deliver', [\App\Http\Controllers\MediaJobController::class, 'deliverJob'])->whereNumber('id')->name('deliver');
        Route::post('/{id}/revision', [\App\Http\Controllers\MediaJobController::class, 'requestRevision'])->whereNumber('id')->name('revision');
        Route::post('/{id}/complete', [\App\Http\Controllers\MediaJobController::class, 'completeAndEvaluate'])->whereNumber('id')->name('complete');
        Route::post('/{id}/nudge', [\App\Http\Controllers\MediaJobController::class, 'nudgeRequester'])->whereNumber('id')->name('nudge');
    });

    // ระบบตรวจสอบหนี้ค้างชำระผู้ป่วย HOSxP และพิมพ์หนังสือติดตามหนี้พร้อม Thai QR Payment
    Route::prefix('debt-collections')->name('debt-collections.')->group(function () {
        Route::get('/', [\App\Http\Controllers\DebtCollectionController::class, 'index'])->name('index');
        Route::get('/api/outstanding', [\App\Http\Controllers\DebtCollectionController::class, 'fetchOutstanding'])->name('api.outstanding');
        Route::get('/api/expense-breakdown', [\App\Http\Controllers\DebtCollectionController::class, 'fetchExpenseBreakdown'])->name('api.expense-breakdown');

        Route::get('/letters', [\App\Http\Controllers\DebtCollectionController::class, 'lettersIndex'])->name('letters');
        Route::post('/letters/issue', [\App\Http\Controllers\DebtCollectionController::class, 'issueLetters'])->name('letters.issue');
        Route::get('/letters/batch-print', [\App\Http\Controllers\DebtCollectionController::class, 'printLetters'])->name('letters.batch-print');
        Route::get('/letters/{id}/print', [\App\Http\Controllers\DebtCollectionController::class, 'printLetters'])->whereNumber('id')->name('letters.print');
        Route::post('/letters/{id}/update', [\App\Http\Controllers\DebtCollectionController::class, 'updateLetter'])->whereNumber('id')->name('letters.update');
        Route::post('/letters/reconcile', [\App\Http\Controllers\DebtCollectionController::class, 'reconcileWithHosxp'])->name('letters.reconcile');

        Route::get('/settings', [\App\Http\Controllers\DebtCollectionController::class, 'settings'])->name('settings');
        Route::post('/settings', [\App\Http\Controllers\DebtCollectionController::class, 'saveSettings'])->name('settings.save');
        Route::post('/settings/preview-qr', [\App\Http\Controllers\DebtCollectionController::class, 'previewQr'])->name('settings.preview-qr');
    });

    // ระบบตรวจสอบสถานะการสำรองข้อมูลฐานข้อมูล HOSxP (Replicate Server Monitor — ตั้งค่าเชื่อมต่อผ่านหน้า Admin ไม่พึ่งพา .env)
    Route::prefix('replicate-monitor')->name('replicate-monitor.')->group(function () {
        Route::get('/', [\App\Http\Controllers\ReplicateMonitorController::class, 'index'])->name('index');
        Route::get('/api/status', [\App\Http\Controllers\ReplicateMonitorController::class, 'fetchStatus'])->name('api.status');
        Route::get('/settings', [\App\Http\Controllers\ReplicateMonitorController::class, 'adminSettings'])->name('settings');
        Route::post('/settings', [\App\Http\Controllers\ReplicateMonitorController::class, 'saveSettings'])->name('settings.save');
        Route::post('/test-connection', [\App\Http\Controllers\ReplicateMonitorController::class, 'testConnection'])->name('test-connection');
        Route::post('/test-line', [\App\Http\Controllers\ReplicateMonitorController::class, 'testLineAlert'])->name('test-line');
    });

});

// osen theme pages

Route::get('/dashboard/sales', [DashboardController::class, 'sales']);
Route::get('/dashboard/clinic', [DashboardController::class, 'clinic']);
Route::get('/dashboard/wallet', [DashboardController::class, 'wallet']);


Route::get('/apps/calendar', [AppsController::class, 'calendar']);
Route::get('/apps/chat', [AppsController::class, 'chat']);
Route::get('/apps/email', [AppsController::class, 'email']);
Route::get('/apps/file-manager', [AppsController::class, 'fileManager']);


Route::get('/invoices', [InvoiceController::class, 'invoice']);
Route::get('/invoices/add', [InvoiceController::class, 'invoiceAdd']);
Route::get('/invoices/details', [InvoiceController::class, 'invoiceDetails']);


Route::get('/hospital/appointments', [HospitalController::class, 'appointments']);
Route::get('/hospital/contacts', [HospitalController::class, 'contacts']);
Route::get('/hospital/departments', [HospitalController::class, 'departments']);
Route::get('/hospital/doctors', [HospitalController::class, 'doctors']);
Route::get('/hospital/doctors/add', [HospitalController::class, 'doctorsAdd']);
Route::get('/hospital/doctors/details', [HospitalController::class, 'doctorsDetails']);
Route::get('/hospital/patients', [HospitalController::class, 'patients']);
Route::get('/hospital/patients/add', [HospitalController::class, 'patientsAdd']);
Route::get('/hospital/patients/details', [HospitalController::class, 'patientsDetails']);
Route::get('/hospital/payments', [HospitalController::class, 'payments']);
Route::get('/hospital/reviews', [HospitalController::class, 'reviews']);
Route::get('/hospital/staffs', [HospitalController::class, 'staffs']);


Route::get('/e-commerce/categories', [ECommerceController::class, 'categories']);
Route::get('/e-commerce/customers', [ECommerceController::class, 'customers']);
Route::get('/e-commerce/orders', [ECommerceController::class, 'orders']);
Route::get('/e-commerce/orders/details', [ECommerceController::class, 'ordersDetails']);
Route::get('/e-commerce/products', [ECommerceController::class, 'products']);
Route::get('/e-commerce/products/add', [ECommerceController::class, 'productsAdd']);
Route::get('/e-commerce/products/details', [ECommerceController::class, 'productsDetails']);
Route::get('/e-commerce/products-grid', [ECommerceController::class, 'productsGrid']);
Route::get('/e-commerce/sellers', [ECommerceController::class, 'sellers']);


Route::get('/pages/email-templates/activation', [PagesController::class, 'emailActivation']);
Route::get('/pages/email-templates/basic', [PagesController::class, 'emailBasic']);
Route::get('/pages/email-templates/invoice', [PagesController::class, 'emailInvoice']);
Route::get('/pages/faq', [PagesController::class, 'faq']);
Route::get('/pages/pricing-1', [PagesController::class, 'pricing1']);
Route::get('/pages/pricing-2', [PagesController::class, 'pricing2']);
Route::get('/pages/coming-soon', [PagesController::class, 'comingSoon']);
Route::get('/pages/maintenance', [PagesController::class, 'maintenance']);
Route::get('/pages/starter', [PagesController::class, 'starter']);
Route::get('/pages/terms-conditions', [PagesController::class, 'termsConditions']);
Route::get('/pages/timeline', [PagesController::class, 'timeline']);
Route::get('/pages/about', [PagesController::class, 'about']);
Route::get('/pages/support', [PagesController::class, 'support']);
Route::get('/pages/contact-us', [PagesController::class, 'contactUs']);


Route::get('/error/400', [ErrorController::class, 'error400']);
Route::get('/error/401', [ErrorController::class, 'error401']);
Route::get('/error/403', [ErrorController::class, 'error403']);
Route::get('/error/404', [ErrorController::class, 'error404']);
Route::get('/error/404-alt', [ErrorController::class, 'error404Alt']);
Route::get('/error/408', [ErrorController::class, 'error408']);
Route::get('/error/500', [ErrorController::class, 'error500']);
Route::get('/error/501', [ErrorController::class, 'error501']);
Route::get('/error/502', [ErrorController::class, 'error502']);
Route::get('/error/503', [ErrorController::class, 'error503']);


Route::get('/ui/accordions', [UIController::class, 'accordions']);
Route::get('/ui/alerts', [UIController::class, 'alerts']);
Route::get('/ui/avatars', [UIController::class, 'avatars']);
Route::get('/ui/badges', [UIController::class, 'badges']);
Route::get('/ui/breadcrumb', [UIController::class, 'breadcrumb']);
Route::get('/ui/buttons', [UIController::class, 'buttons']);
Route::get('/ui/cards', [UIController::class, 'cards']);
Route::get('/ui/carousel', [UIController::class, 'carousel']);
Route::get('/ui/collapse', [UIController::class, 'collapse']);
Route::get('/ui/dropdowns', [UIController::class, 'dropdowns']);
Route::get('/ui/ratio', [UIController::class, 'ratios']);
Route::get('/ui/grid', [UIController::class, 'grid']);
Route::get('/ui/links', [UIController::class, 'links']);
Route::get('/ui/list-group', [UIController::class, 'listGroup']);
Route::get('/ui/modals', [UIController::class, 'modals']);
Route::get('/ui/notifications', [UIController::class, 'notifications']);
Route::get('/ui/offcanvas', [UIController::class, 'offcanvas']);
Route::get('/ui/placeholders', [UIController::class, 'placeholders']);
Route::get('/ui/pagination', [UIController::class, 'pagination']);
Route::get('/ui/popovers', [UIController::class, 'popovers']);
Route::get('/ui/progress', [UIController::class, 'progress']);
Route::get('/ui/spinners', [UIController::class, 'spinners']);
Route::get('/ui/tabs', [UIController::class, 'tabs']);
Route::get('/ui/tooltips', [UIController::class, 'tooltips']);
Route::get('/ui/typography', [UIController::class, 'typography']);
Route::get('/ui/utilities', [UIController::class, 'utilities']);


Route::get('/extended/dragula', [ExtendedUIController::class, 'dragula']);
Route::get('/extended/sweet-alert', [ExtendedUIController::class, 'sweetalerts']);
Route::get('/extended/ratings', [ExtendedUIController::class, 'ratings']);
Route::get('/extended/scrollbar', [ExtendedUIController::class, 'scrollbar']);


Route::get('/icons/tabler', [IconsController::class, 'tabler']);
Route::get('/icons/solar', [IconsController::class, 'solar']);


Route::get('/charts/area', [ChartsController::class, 'area']);
Route::get('/charts/bar', [ChartsController::class, 'bar']);
Route::get('/charts/bubble', [ChartsController::class, 'bubble']);
Route::get('/charts/candlestick', [ChartsController::class, 'candlestick']);
Route::get('/charts/column', [ChartsController::class, 'column']);
Route::get('/charts/heatmap', [ChartsController::class, 'heatmap']);
Route::get('/charts/line', [ChartsController::class, 'line']);
Route::get('/charts/mixed', [ChartsController::class, 'mixed']);
Route::get('/charts/timeline', [ChartsController::class, 'timeline']);
Route::get('/charts/boxplot', [ChartsController::class, 'boxplot']);
Route::get('/charts/treemap', [ChartsController::class, 'treemap']);
Route::get('/charts/pie', [ChartsController::class, 'pie']);
Route::get('/charts/radar', [ChartsController::class, 'radar']);
Route::get('/charts/radialbar', [ChartsController::class, 'radialbar']);
Route::get('/charts/scatter', [ChartsController::class, 'scatter']);
Route::get('/charts/polar', [ChartsController::class, 'polar']);
Route::get('/charts/sparklines', [ChartsController::class, 'sparklines']);


Route::get('/forms/basic', [FormsController::class, 'basic']);
Route::get('/forms/inputmask', [FormsController::class, 'inputMask']);
Route::get('/forms/picker', [FormsController::class, 'picker']);
Route::get('/forms/select', [FormsController::class, 'select']);
Route::get('/forms/slider', [FormsController::class, 'slider']);
Route::get('/forms/validation', [FormsController::class, 'validation']);
Route::get('/forms/wizard', [FormsController::class, 'wizard']);
Route::get('/forms/file-uploads', [FormsController::class, 'fileUploads']);
Route::get('/forms/editors', [FormsController::class, 'editors']);
Route::get('/forms/layouts', [FormsController::class, 'layouts']);


Route::get('/tables/basic', [TablesController::class, 'basic']);
Route::get('/tables/gridjs', [TablesController::class, 'gridjs']);


Route::get('/maps/vector', [MapsController::class, 'vector']);
Route::get('/maps/leaflet', [MapsController::class, 'leaflet']);


Route::get('/layouts/horizontal', [LayoutsController::class, 'horizontal']);
Route::get('/layouts/compact', [LayoutsController::class, 'compact']);
Route::get('/layouts/detached', [LayoutsController::class, 'detached']);
Route::get('/layouts/full', [LayoutsController::class, 'full']);
Route::get('/layouts/fullscreen', [LayoutsController::class, 'fullscreen']);
Route::get('/layouts/hover', [LayoutsController::class, 'hoverMenu']);
Route::get('/layouts/icon-view', [LayoutsController::class, 'iconView']);
Route::get('/layouts/dark', [LayoutsController::class, 'dark']);


// These routes are only for demo purpose, remove them in production. For authentication, use routes define in auth.php

Route::get('/auth/login', function () {
    return Inertia::render('auth/login/index', [
        'canResetPassword' => Route::has('password.request'),
        'status' => session('status'),
        'lineLoginConfigured' => app(\App\Services\LineOaMessagingService::class)->isLoginConfigured(),
    ]);
});

// Route::get('/auth/register', function () {
//     return Inertia::render('auth/register/index');
// });

Route::get('/auth/logout', function () {
    return Inertia::render('auth/logout/index');
});

Route::get('/auth/forgot-password', function () {
    return Inertia::render('auth/forgot-password/index');
});

Route::get('/auth/reset-password', function () {
    return Inertia::render('auth/reset-password/index');
});

Route::get('/auth/verify-email', function () {
    return Inertia::render('auth/verify-email/index');
});

Route::get('/auth/confirm-password', function () {
    return Inertia::render('auth/confirm-password/index');
});

Route::get('/auth/lock-screen', function () {
    return Inertia::render('auth/lock-screen/index');
});

Route::get('/auth/confirm-mail', function () {
    return Inertia::render('auth/confirm-mail/index');
});

Route::get('/auth/login-pin', function () {
    return Inertia::render('auth/login-pin/index');
});

Route::get('/auth/two-factor', function () {
    return Inertia::render('auth/two-factor/index');
});

Route::get('/auth/account-deactivation', function () {
    return Inertia::render('auth/account-deactivation/index');
});

