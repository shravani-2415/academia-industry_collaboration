<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/src/Core/Autoload.php';

use Portal\Core\Auth;
use Portal\Core\Database;
use Portal\Core\Env;
use Portal\Core\HttpException;
use Portal\Core\Request;
use Portal\Core\Response;
use Portal\Modules\Admin\AdminController;
use Portal\Modules\Auth\AuthController;
use Portal\Modules\Company\CompanyController;
use Portal\Modules\Faculty\FacultyController;
use Portal\Modules\Institute\InstituteController;
use Portal\Modules\Student\StudentController;

Env::load();

$request = new Request();
Response::applyCorsHeaders($request);

if ($request->method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$path = $request->path;

// Serve allowed static frontend assets from project root
$staticWhitelist = [
    '/' => ['file' => 'index.html', 'mime' => 'text/html; charset=utf-8'],
    '/index.html' => ['file' => 'index.html', 'mime' => 'text/html; charset=utf-8'],
    '/register.html' => ['file' => 'register.html', 'mime' => 'text/html; charset=utf-8'],
    '/login.html' => ['file' => 'login.html', 'mime' => 'text/html; charset=utf-8'],
    '/portal.html' => ['file' => 'portal.html', 'mime' => 'text/html; charset=utf-8'],
    '/student.html' => ['file' => 'student.html', 'mime' => 'text/html; charset=utf-8'],
    '/faculty.html' => ['file' => 'faculty.html', 'mime' => 'text/html; charset=utf-8'],
    '/company.html' => ['file' => 'company.html', 'mime' => 'text/html; charset=utf-8'],
    '/institute.html' => ['file' => 'institute.html', 'mime' => 'text/html; charset=utf-8'],
    '/admin.html' => ['file' => 'admin.html', 'mime' => 'text/html; charset=utf-8'],
    '/portfolio.html' => ['file' => 'portfolio.html', 'mime' => 'text/html; charset=utf-8'],
    '/styles/tokens.css' => ['file' => 'styles/tokens.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/base.css' => ['file' => 'styles/base.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/components.css' => ['file' => 'styles/components.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/landing.css' => ['file' => 'styles/landing.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/auth.css' => ['file' => 'styles/auth.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/student.css' => ['file' => 'styles/student.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/faculty.css' => ['file' => 'styles/faculty.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/company.css' => ['file' => 'styles/company.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/institute.css' => ['file' => 'styles/institute.css', 'mime' => 'text/css; charset=utf-8'],
    '/styles/admin.css' => ['file' => 'styles/admin.css', 'mime' => 'text/css; charset=utf-8'],
    '/scripts/main.js' => ['file' => 'scripts/main.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/api-client.js' => ['file' => 'scripts/api-client.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/register.js' => ['file' => 'scripts/register.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/login.js' => ['file' => 'scripts/login.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/portal.js' => ['file' => 'scripts/portal.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/student.js' => ['file' => 'scripts/student.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/faculty.js' => ['file' => 'scripts/faculty.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/company.js' => ['file' => 'scripts/company.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/institute.js' => ['file' => 'scripts/institute.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/admin.js' => ['file' => 'scripts/admin.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/scripts/portfolio.js' => ['file' => 'scripts/portfolio.js', 'mime' => 'application/javascript; charset=utf-8'],
    '/shared/validation.js' => ['file' => 'shared/validation.js', 'mime' => 'application/javascript; charset=utf-8'],
];

if (!str_starts_with($path, '/api/')) {
    if (!in_array($request->method, ['GET', 'HEAD'], true)) {
        Response::error(405, 'Method not allowed.');
    }
    if (!isset($staticWhitelist[$path])) {
        Response::error(404, 'Not found.');
    }
    $rootDir = dirname(__DIR__, 2);
    $asset = $staticWhitelist[$path];
    $absFile = $rootDir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $asset['file']);
    if (!is_file($absFile)) {
        Response::error(404, 'File not found.');
    }
    http_response_code(200);
    header('Content-Type: ' . $asset['mime']);
    readfile($absFile);
    exit;
}

// Normalize both /api/v1/* and /api/* to /api/v1/*
$route = str_starts_with($path, '/api/v1/') ? $path : ('/api/v1/' . substr($path, strlen('/api/')));
$method = $request->method;

try {
    // Public Auth, Catalog & Health
    if ($method === 'GET' && $route === '/api/v1/health') AuthController::health();
    if ($method === 'GET' && $route === '/api/v1/catalog') AuthController::catalog();
    if ($method === 'GET' && $route === '/api/v1/institutes/approved') AuthController::approvedInstitutes();
    if ($method === 'POST' && $route === '/api/v1/auth/register') AuthController::register($request);
    if ($method === 'POST' && $route === '/api/v1/auth/login') AuthController::login($request);
    if ($method === 'POST' && $route === '/api/v1/auth/logout') AuthController::logout($request);
    if ($method === 'GET' && $route === '/api/v1/auth/me') AuthController::me($request);

    // Shared Read-Only Portfolio Link
    if ($method === 'GET' && preg_match('#^/api/v1/portfolio/shared/([^/]+)$#', $route, $m)) {
        StudentController::sharedPortfolio(urldecode($m[1]));
    }

    // Shared Authenticated Notifications (all roles)
    if ($method === 'GET' && $route === '/api/v1/notifications') {
        $ctx = Auth::requireAuth($request, false);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50');
        $stmt->execute([$ctx['user']['id']]);
        $items = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);
        Response::json(200, ['notifications' => $items]);
    }
    if ($method === 'POST' && $route === '/api/v1/notifications/read-all') {
        $ctx = Auth::requireAuth($request);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    // Student Module
    if ($method === 'GET' && $route === '/api/v1/student/overview') StudentController::overview($request);
    if ($method === 'GET' && $route === '/api/v1/student/profile') StudentController::getProfile($request);
    if ($method === 'PUT' && $route === '/api/v1/student/profile') StudentController::updateProfile($request);
    if ($method === 'POST' && $route === '/api/v1/student/profile/education') StudentController::addJsonListItem($request, 'education');
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/education/([^/]+)$#', $route, $m)) StudentController::deleteJsonListItem($request, 'education', urldecode($m[1]));
    if ($method === 'POST' && $route === '/api/v1/student/profile/experience') StudentController::addJsonListItem($request, 'experience');
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/experience/([^/]+)$#', $route, $m)) StudentController::deleteJsonListItem($request, 'experience', urldecode($m[1]));
    if ($method === 'POST' && $route === '/api/v1/student/profile/achievements') StudentController::addJsonListItem($request, 'achievements');
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/achievements/([^/]+)$#', $route, $m)) StudentController::deleteJsonListItem($request, 'achievements', urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/documents') StudentController::listDocuments($request);
    if ($method === 'POST' && $route === '/api/v1/student/documents') StudentController::uploadDocument($request);
    if ($method === 'POST' && preg_match('#^/api/v1/student/documents/([^/]+)/submit$#', $route, $m)) StudentController::submitDocument($request, urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/student/documents/([^/]+)/file$#', $route, $m)) StudentController::downloadDocumentFile($request, urldecode($m[1]));
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/v1/student/documents/([^/]+)$#', $route, $m)) StudentController::replaceDocument($request, urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/documents/([^/]+)$#', $route, $m)) StudentController::deleteDocument($request, urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/skills') StudentController::listSkills($request);
    if ($method === 'POST' && $route === '/api/v1/student/skills') StudentController::addSkill($request);
    if ($method === 'GET' && preg_match('#^/api/v1/student/skills/([^/]+)/certificate$#', $route, $m)) StudentController::downloadSkillCertificate($request, urldecode($m[1]));
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/v1/student/skills/([^/]+)/certificate$#', $route, $m)) StudentController::updateSkillCertificate($request, urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/skills/([^/]+)$#', $route, $m)) StudentController::deleteSkill($request, urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/opportunities') StudentController::listOpportunities($request);
    if ($method === 'GET' && preg_match('#^/api/v1/student/opportunities/([^/]+)$#', $route, $m)) StudentController::getOpportunity($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/opportunities/([^/]+)/apply$#', $route, $m)) StudentController::applyToOpportunity($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/student/applications') StudentController::listApplications($request);

    if ($method === 'GET' && $route === '/api/v1/student/trainings') StudentController::listTrainings($request);
    if ($method === 'POST' && preg_match('#^/api/v1/student/trainings/([^/]+)/register$#', $route, $m)) StudentController::registerTraining($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/trainings/([^/]+)/cancel$#', $route, $m)) StudentController::cancelTraining($request, urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/internships') StudentController::listInternships($request);
    if ($method === 'GET' && $route === '/api/v1/student/events') StudentController::listEvents($request);
    if ($method === 'POST' && preg_match('#^/api/v1/student/events/([^/]+)/register$#', $route, $m)) StudentController::registerEvent($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/events/([^/]+)/cancel$#', $route, $m)) StudentController::cancelEvent($request, urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/portfolio') StudentController::getPortfolio($request);
    if ($method === 'PUT' && $route === '/api/v1/student/portfolio/settings') StudentController::updatePortfolioSettings($request);

    if ($method === 'GET' && $route === '/api/v1/student/notifications') StudentController::listNotifications($request);
    if ($method === 'POST' && $route === '/api/v1/student/notifications/read-all') StudentController::markAllNotificationsRead($request);
    if ($method === 'POST' && preg_match('#^/api/v1/student/notifications/([^/]+)/read$#', $route, $m)) StudentController::markNotificationRead($request, urldecode($m[1]));

    // Faculty Module
    if ($method === 'GET' && $route === '/api/v1/faculty/overview') FacultyController::overview($request);
    if ($method === 'GET' && $route === '/api/v1/faculty/profile') FacultyController::getProfile($request);
    if ($method === 'PUT' && $route === '/api/v1/faculty/profile') FacultyController::updateProfile($request);
    if ($method === 'GET' && $route === '/api/v1/faculty/opportunities') FacultyController::listApprovedOpportunities($request);
    if ($method === 'GET' && preg_match('#^/api/v1/faculty/opportunities/([^/]+)$#', $route, $m)) FacultyController::getOpportunity($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/opportunities/([^/]+)/apply$#', $route, $m)) FacultyController::applyToOpportunity($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/applications') FacultyController::listApplications($request);
    if ($method === 'GET' && $route === '/api/v1/faculty/trainings') FacultyController::listTrainings($request);
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/trainings/([^/]+)/register$#', $route, $m)) FacultyController::registerTraining($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/trainings/([^/]+)/cancel$#', $route, $m)) FacultyController::cancelTraining($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/collaborations') FacultyController::listCollaborations($request);
    if ($method === 'POST' && $route === '/api/v1/faculty/collaborations') FacultyController::createCollaboration($request);
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/collaborations/([^/]+)/respond$#', $route, $m)) FacultyController::respondCollaboration($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/research-projects') FacultyController::researchAndProjects($request);
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/engagements/([^/]+)/progress$#', $route, $m)) FacultyController::updateEngagementProgress($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/events') FacultyController::listEvents($request);
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/events/([^/]+)/register$#', $route, $m)) FacultyController::registerEvent($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/events/([^/]+)/cancel$#', $route, $m)) FacultyController::cancelEvent($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/activities') FacultyController::listActivities($request);
    if ($method === 'POST' && $route === '/api/v1/faculty/feedback') FacultyController::submitFeedback($request);
    if ($method === 'GET' && $route === '/api/v1/faculty/notifications') FacultyController::listNotifications($request);
    if ($method === 'POST' && $route === '/api/v1/faculty/notifications/read-all') FacultyController::markAllNotificationsRead($request);
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/notifications/([^/]+)/read$#', $route, $m)) FacultyController::markNotificationRead($request, urldecode($m[1]));

    // Company Module
    if ($method === 'GET' && $route === '/api/v1/company/overview') CompanyController::overview($request);
    if ($method === 'GET' && $route === '/api/v1/company/profile') CompanyController::getProfile($request);
    if ($method === 'PUT' && $route === '/api/v1/company/profile') CompanyController::updateProfile($request);
    if ($method === 'GET' && $route === '/api/v1/company/opportunities') CompanyController::listOpportunities($request);
    if ($method === 'POST' && $route === '/api/v1/company/opportunities') CompanyController::createOpportunity($request);
    if ($method === 'PUT' && preg_match('#^/api/v1/company/opportunities/([^/]+)$#', $route, $m)) CompanyController::updateOpportunity($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/applications') CompanyController::listAllApplications($request);
    if ($method === 'GET' && preg_match('#^/api/v1/company/opportunities/([^/]+)/applicants$#', $route, $m)) CompanyController::listApplicants($request, urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/company/applications/([^/]+)/documents/([^/]+)/file$#', $route, $m)) CompanyController::downloadSharedDocument($request, urldecode($m[1]), urldecode($m[2]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/applications/([^/]+)/status$#', $route, $m)) CompanyController::updateApplicationStatus($request, urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/faculty-applications/([^/]+)/status$#', $route, $m)) CompanyController::updateFacultyApplicationStatus($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/internships') CompanyController::listInternships($request);
    if ($method === 'POST' && $route === '/api/v1/company/internships') CompanyController::createOrUpdateInternship($request);
    if ($method === 'GET' && $route === '/api/v1/company/faculty-engagements') CompanyController::listFacultyEngagements($request);
    if ($method === 'POST' && $route === '/api/v1/company/faculty-engagements') CompanyController::createOrUpdateFacultyEngagement($request);
    if ($method === 'GET' && $route === '/api/v1/company/trainings') CompanyController::listTrainings($request);
    if ($method === 'POST' && $route === '/api/v1/company/trainings') CompanyController::createTraining($request);
    if ($method === 'PUT' && preg_match('#^/api/v1/company/trainings/([^/]+)$#', $route, $m)) CompanyController::updateTraining($request, urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/company/trainings/([^/]+)/registrations$#', $route, $m)) CompanyController::listTrainingRegistrations($request, urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/trainings/([^/]+)/registrations/([^/]+)$#', $route, $m)) CompanyController::updateTrainingRegistration($request, urldecode($m[1]), urldecode($m[2]));
    if ($method === 'GET' && $route === '/api/v1/company/events') CompanyController::listEventRequests($request);
    if ($method === 'POST' && preg_match('#^/api/v1/company/events/([^/]+)/respond$#', $route, $m)) CompanyController::respondEventRequest($request, urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/events/([^/]+)/representative$#', $route, $m)) CompanyController::assignEventRepresentative($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/collaborations') CompanyController::listCollaborations($request);
    if ($method === 'POST' && $route === '/api/v1/company/collaborations') CompanyController::createCollaboration($request);
    if ($method === 'POST' && preg_match('#^/api/v1/company/collaborations/([^/]+)/respond$#', $route, $m)) CompanyController::respondCollaboration($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/reports') CompanyController::reports($request);
    if ($method === 'GET' && $route === '/api/v1/company/notifications') CompanyController::listNotifications($request);
    if ($method === 'POST' && $route === '/api/v1/company/notifications/read-all') CompanyController::markAllNotificationsRead($request);
    if ($method === 'POST' && preg_match('#^/api/v1/company/notifications/([^/]+)/read$#', $route, $m)) CompanyController::markNotificationRead($request, urldecode($m[1]));

    // Institute Module
    if ($method === 'GET' && $route === '/api/v1/institute/overview') InstituteController::overview($request);
    if ($method === 'GET' && $route === '/api/v1/institute/profile') InstituteController::getProfile($request);
    if ($method === 'PUT' && $route === '/api/v1/institute/profile') InstituteController::updateProfile($request);
    if ($method === 'GET' && $route === '/api/v1/institute/notifications') InstituteController::listNotifications($request);
    if ($method === 'POST' && $route === '/api/v1/institute/notifications/read-all') InstituteController::markAllNotificationsRead($request);
    if ($method === 'POST' && preg_match('#^/api/v1/institute/notifications/([^/]+)/read$#', $route, $m)) InstituteController::markNotificationRead($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/verification-queue') InstituteController::verificationQueue($request);
    if ($method === 'POST' && $route === '/api/v1/institute/verify') InstituteController::verifyMember($request);
    if ($method === 'POST' && $route === '/api/v1/institute/verify-bulk') InstituteController::bulkVerifyMembers($request);
    if ($method === 'GET' && $route === '/api/v1/institute/posts') InstituteController::listPostsForReview($request);
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/assign$#', $route, $m)) InstituteController::assignOpportunity($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/review$#', $route, $m)) InstituteController::reviewOpportunity($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/lifecycle$#', $route, $m)) InstituteController::opportunityLifecycle($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/trainings/([^/]+)/review$#', $route, $m)) InstituteController::reviewTraining($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/trainings/([^/]+)/lifecycle$#', $route, $m)) InstituteController::trainingLifecycle($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/applications') InstituteController::listApplications($request);
    if ($method === 'POST' && preg_match('#^/api/v1/institute/applications/([^/]+)/follow-up$#', $route, $m)) InstituteController::followUpApplication($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/internships') InstituteController::listInternships($request);
    if ($method === 'GET' && $route === '/api/v1/institute/student-credentials') InstituteController::listStudentCredentials($request);
    if ($method === 'GET' && preg_match('#^/api/v1/institute/student-credentials/(document|skill)/([^/]+)/file$#', $route, $m)) InstituteController::downloadStudentCredentialFile($request, $m[1], urldecode($m[2]));
    if ($method === 'POST' && $route === '/api/v1/institute/student-credentials/review') InstituteController::reviewStudentCredential($request);
    if ($method === 'GET' && $route === '/api/v1/institute/events-collaborations') InstituteController::listEventsAndCollaborations($request);
    if ($method === 'GET' && $route === '/api/v1/institute/collaborations') InstituteController::listCollaborations($request);
    if ($method === 'GET' && $route === '/api/v1/institute/faculty-activities') InstituteController::facultyActivities($request);
    if ($method === 'POST' && $route === '/api/v1/institute/events') InstituteController::createEventRequest($request);
    if ($method === 'POST' && preg_match('#^/api/v1/institute/events/([^/]+)/clarify$#', $route, $m)) InstituteController::clarifyEventRequest($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/reports') InstituteController::reports($request);

    // Platform Admin Module
    if ($method === 'GET' && $route === '/api/v1/admin/verification-queue') AdminController::verificationQueue($request);
    if ($method === 'POST' && $route === '/api/v1/admin/verify') AdminController::verifyOrg($request);
    if ($method === 'GET' && $route === '/api/v1/admin/overview') AdminController::overview($request);
    if ($method === 'GET' && $route === '/api/v1/admin/users') AdminController::users($request);
    if ($method === 'POST' && preg_match('#^/api/v1/admin/users/([^/]+)/access$#', $route, $m)) AdminController::manageUserAccess($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/users/([^/]+)/role$#', $route, $m)) AdminController::manageUserRole($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/institutions') AdminController::institutions($request);
    if ($method === 'GET' && preg_match('#^/api/v1/admin/institutions/([^/]+)$#', $route, $m)) AdminController::institutionDetail($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/institutions/([^/]+)/access$#', $route, $m)) AdminController::manageInstitutionAccess($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/companies') AdminController::companies($request);
    if ($method === 'GET' && preg_match('#^/api/v1/admin/companies/([^/]+)$#', $route, $m)) AdminController::companyDetail($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/companies/([^/]+)/access$#', $route, $m)) AdminController::manageCompanyAccess($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/opportunities') AdminController::opportunities($request);
    if ($method === 'GET' && preg_match('#^/api/v1/admin/opportunities/([^/]+)$#', $route, $m)) AdminController::opportunityDetail($request, urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/opportunities/([^/]+)/intervene$#', $route, $m)) AdminController::interveneOpportunity($request, urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/applications-placements') AdminController::applicationsPlacements($request);
    if ($method === 'GET' && $route === '/api/v1/admin/events-collaborations') AdminController::eventsCollaborations($request);
    if ($method === 'GET' && $route === '/api/v1/admin/documents') AdminController::documents($request);
    if (str_starts_with($route, '/api/v1/admin/audit-logs')) AdminController::auditLogs($request);
    if ($method === 'GET' && $route === '/api/v1/admin/reports') AdminController::reports($request);
    if ($method === 'GET' && $route === '/api/v1/admin/notifications') AdminController::notifications($request);
    if ($method === 'POST' && $route === '/api/v1/admin/notifications/read-all') AdminController::markAllNotificationsRead($request);
    if ($method === 'POST' && preg_match('#^/api/v1/admin/notifications/([^/]+)/read$#', $route, $m)) AdminController::markNotificationRead($request, urldecode($m[1]));

    Response::error(404, 'Endpoint not found.');
} catch (HttpException $e) {
    Response::error($e->statusCode, $e->getMessage(), $e->errors);
} catch (\Throwable $e) {
    $debug = Env::getBool('APP_DEBUG', false);
    $code = ($e->getCode() >= 400 && $e->getCode() < 600) ? (int)$e->getCode() : 500;
    Response::error($code, $debug ? $e->getMessage() : ($code === 503 ? $e->getMessage() : 'Internal server error.'));
}
