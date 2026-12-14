<?php

declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/src/helpers.php';
require_once dirname(__DIR__) . '/src/mail.php';
require_once dirname(__DIR__) . '/src/modules/auth.php';
require_once dirname(__DIR__) . '/src/modules/student.php';
require_once dirname(__DIR__) . '/src/modules/faculty.php';
require_once dirname(__DIR__) . '/src/modules/company.php';
require_once dirname(__DIR__) . '/src/modules/institute.php';
require_once dirname(__DIR__) . '/src/modules/admin.php';

load_backend_env();
apply_cors();

$method = request_method();
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$path = request_path();
if ($path === '/' || $path === '') {
    send_json(200, [
        'service' => 'Academia-Industry Collaboration Portal PHP API',
        'health' => '/api/v1/health',
    ]);
}

if (!str_starts_with($path, '/api/')) {
    send_error(404, 'Not found.');
}

// Normalize both /api/* and /api/v1/*
$route = str_starts_with($path, '/api/v1/')
    ? $path
    : ('/api/v1/' . substr($path, strlen('/api/')));

try {
    // Public Auth, Catalog & Health
    if ($method === 'GET' && $route === '/api/v1/health') auth_health();
    if ($method === 'GET' && $route === '/api/v1/catalog') auth_catalog();
    if ($method === 'GET' && $route === '/api/v1/institutes/approved') auth_approved_institutes();
    if ($method === 'POST' && $route === '/api/v1/auth/register') auth_register();
    if ($method === 'POST' && $route === '/api/v1/auth/login') auth_login();
    if ($method === 'POST' && $route === '/api/v1/auth/forgot-password') auth_forgot_password();
    if ($method === 'POST' && $route === '/api/v1/auth/reset-password/validate') auth_validate_reset_token();
    if ($method === 'POST' && $route === '/api/v1/auth/reset-password') auth_reset_password();
    if ($method === 'POST' && $route === '/api/v1/auth/logout') auth_logout();
    if ($method === 'GET' && $route === '/api/v1/auth/me') auth_me();

    // Authenticated Account Settings (All signed-in roles)
    if ($method === 'GET' && $route === '/api/v1/account/settings') account_get_settings();
    if ($method === 'POST' && $route === '/api/v1/account/email-change/request') account_request_email_change();
    if ($method === 'POST' && $route === '/api/v1/account/email-change/verify') account_verify_email_change();
    if ($method === 'POST' && $route === '/api/v1/account/email-change/cancel') account_cancel_email_change();
    if ($method === 'POST' && $route === '/api/v1/account/change-password') account_change_password();

    // Shared Read-Only Portfolio Link
    if ($method === 'GET' && preg_match('#^/api/v1/portfolio/shared/([^/]+)$#', $route, $m)) {
        student_shared_portfolio(urldecode($m[1]));
    }

    // Student Module
    if ($method === 'GET' && $route === '/api/v1/student/overview') student_overview();
    if ($method === 'GET' && $route === '/api/v1/student/profile') student_get_profile();
    if ($method === 'PUT' && $route === '/api/v1/student/profile') student_update_profile();
    if ($method === 'POST' && $route === '/api/v1/student/profile/education') student_add_profile_item('education');
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/education/([^/]+)$#', $route, $m)) student_delete_profile_item('education', urldecode($m[1]));
    if ($method === 'POST' && $route === '/api/v1/student/profile/experience') student_add_profile_item('experience');
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/experience/([^/]+)$#', $route, $m)) student_delete_profile_item('experience', urldecode($m[1]));
    if ($method === 'POST' && $route === '/api/v1/student/profile/achievements') student_add_profile_item('achievements');
    if ($method === 'POST' && preg_match('#^/api/v1/student/profile/achievements/([^/]+)/certificate$#', $route, $m)) student_upload_achievement_certificate(urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/student/profile/achievements/([^/]+)/certificate$#', $route, $m)) student_download_achievement_certificate(urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/achievements/([^/]+)/certificate$#', $route, $m)) student_delete_achievement_certificate(urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/profile/achievements/([^/]+)$#', $route, $m)) student_delete_profile_item('achievements', urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/documents') student_list_documents();
    if ($method === 'POST' && $route === '/api/v1/student/documents') student_upload_document();
    if ($method === 'POST' && preg_match('#^/api/v1/student/documents/([^/]+)/submit$#', $route, $m)) student_submit_document(urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/student/documents/([^/]+)/file$#', $route, $m)) student_download_document_file(urldecode($m[1]));
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/v1/student/documents/([^/]+)$#', $route, $m)) student_replace_document(urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/documents/([^/]+)$#', $route, $m)) student_delete_document(urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/skills') student_list_skills();
    if ($method === 'POST' && $route === '/api/v1/student/skills') student_add_skill();
    if ($method === 'GET' && preg_match('#^/api/v1/student/skills/([^/]+)/certificate$#', $route, $m)) student_download_skill_certificate(urldecode($m[1]));
    if (($method === 'PUT' || $method === 'POST') && preg_match('#^/api/v1/student/skills/([^/]+)/certificate$#', $route, $m)) student_update_skill_certificate(urldecode($m[1]));
    if ($method === 'DELETE' && preg_match('#^/api/v1/student/skills/([^/]+)$#', $route, $m)) student_delete_skill(urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/opportunities') student_list_opportunities();
    if ($method === 'GET' && preg_match('#^/api/v1/student/opportunities/([^/]+)$#', $route, $m)) student_get_opportunity(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/opportunities/([^/]+)/apply$#', $route, $m)) student_apply_opportunity(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/student/applications') student_list_applications();

    if ($method === 'GET' && $route === '/api/v1/student/trainings') student_list_trainings();
    if ($method === 'POST' && preg_match('#^/api/v1/student/trainings/([^/]+)/register$#', $route, $m)) student_register_training(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/trainings/([^/]+)/cancel$#', $route, $m)) student_cancel_training(urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/internships') student_list_internships();
    if ($method === 'GET' && $route === '/api/v1/student/events') student_list_events();
    if ($method === 'POST' && preg_match('#^/api/v1/student/events/([^/]+)/register$#', $route, $m)) student_register_event(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/student/events/([^/]+)/cancel$#', $route, $m)) student_cancel_event(urldecode($m[1]));

    if ($method === 'GET' && $route === '/api/v1/student/portfolio') student_get_portfolio();
    if ($method === 'PUT' && $route === '/api/v1/student/portfolio/settings') student_update_portfolio_settings();

    if ($method === 'GET' && $route === '/api/v1/student/notifications') module_list_notifications('student');
    if ($method === 'POST' && $route === '/api/v1/student/notifications/read-all') module_mark_all_notifications_read('student');
    if ($method === 'POST' && preg_match('#^/api/v1/student/notifications/([^/]+)/read$#', $route, $m)) module_mark_notification_read('student', urldecode($m[1]));

    // Faculty Module
    if ($method === 'GET' && $route === '/api/v1/faculty/overview') faculty_overview();
    if ($method === 'GET' && $route === '/api/v1/faculty/profile') faculty_get_profile();
    if ($method === 'PUT' && $route === '/api/v1/faculty/profile') faculty_update_profile();
    if ($method === 'GET' && $route === '/api/v1/faculty/opportunities') faculty_list_opportunities();
    if ($method === 'GET' && preg_match('#^/api/v1/faculty/opportunities/([^/]+)$#', $route, $m)) faculty_get_opportunity(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/opportunities/([^/]+)/apply$#', $route, $m)) faculty_apply_opportunity(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/applications') faculty_list_applications();
    if ($method === 'GET' && $route === '/api/v1/faculty/trainings') faculty_list_trainings();
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/trainings/([^/]+)/register$#', $route, $m)) faculty_register_training(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/trainings/([^/]+)/cancel$#', $route, $m)) faculty_cancel_training(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/collaborations') faculty_list_collaborations();
    if ($method === 'POST' && $route === '/api/v1/faculty/collaborations') faculty_create_collaboration();
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/collaborations/([^/]+)/respond$#', $route, $m)) faculty_respond_collaboration(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/research-projects') faculty_research_projects();
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/engagements/([^/]+)/progress$#', $route, $m)) faculty_update_engagement_progress(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/events') faculty_list_events();
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/events/([^/]+)/register$#', $route, $m)) faculty_register_event(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/events/([^/]+)/cancel$#', $route, $m)) faculty_cancel_event(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/faculty/activities') faculty_list_activities();
    if ($method === 'POST' && $route === '/api/v1/faculty/feedback') faculty_submit_feedback();
    if ($method === 'GET' && $route === '/api/v1/faculty/notifications') module_list_notifications('faculty');
    if ($method === 'POST' && $route === '/api/v1/faculty/notifications/read-all') module_mark_all_notifications_read('faculty');
    if ($method === 'POST' && preg_match('#^/api/v1/faculty/notifications/([^/]+)/read$#', $route, $m)) module_mark_notification_read('faculty', urldecode($m[1]));

    // Company Module
    if ($method === 'GET' && $route === '/api/v1/company/overview') company_overview();
    if ($method === 'GET' && $route === '/api/v1/company/profile') company_get_profile();
    if ($method === 'PUT' && $route === '/api/v1/company/profile') company_update_profile();
    if ($method === 'GET' && $route === '/api/v1/company/opportunities') company_list_opportunities();
    if ($method === 'POST' && $route === '/api/v1/company/opportunities') company_save_post('opportunity', null);
    if ($method === 'PUT' && preg_match('#^/api/v1/company/opportunities/([^/]+)$#', $route, $m)) company_save_post('opportunity', urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/applications') company_list_all_applications();
    if ($method === 'GET' && preg_match('#^/api/v1/company/opportunities/([^/]+)/applicants$#', $route, $m)) company_list_applicants(urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/company/applications/([^/]+)/documents/([^/]+)/file$#', $route, $m)) company_download_shared_document(urldecode($m[1]), urldecode($m[2]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/applications/([^/]+)/status$#', $route, $m)) company_update_application_status(urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/faculty-applications/([^/]+)/status$#', $route, $m)) company_update_application_status(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/internships') company_list_internships();
    if ($method === 'POST' && $route === '/api/v1/company/internships') company_save_internship();
    if ($method === 'GET' && $route === '/api/v1/company/faculty-engagements') company_list_faculty_engagements();
    if ($method === 'POST' && $route === '/api/v1/company/faculty-engagements') company_save_faculty_engagement();
    if ($method === 'GET' && $route === '/api/v1/company/trainings') company_list_trainings();
    if ($method === 'POST' && $route === '/api/v1/company/trainings') company_save_post('training', null);
    if ($method === 'PUT' && preg_match('#^/api/v1/company/trainings/([^/]+)$#', $route, $m)) company_save_post('training', urldecode($m[1]));
    if ($method === 'GET' && preg_match('#^/api/v1/company/trainings/([^/]+)/registrations$#', $route, $m)) company_list_training_registrations(urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/trainings/([^/]+)/registrations/([^/]+)$#', $route, $m)) company_update_training_registration(urldecode($m[1]), urldecode($m[2]));
    if ($method === 'GET' && $route === '/api/v1/company/events') company_list_events();
    if ($method === 'POST' && preg_match('#^/api/v1/company/events/([^/]+)/respond$#', $route, $m)) company_respond_event(urldecode($m[1]));
    if ($method === 'PUT' && preg_match('#^/api/v1/company/events/([^/]+)/representative$#', $route, $m)) company_assign_representative(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/collaborations') company_list_collaborations();
    if ($method === 'POST' && $route === '/api/v1/company/collaborations') company_create_collaboration();
    if ($method === 'POST' && preg_match('#^/api/v1/company/collaborations/([^/]+)/respond$#', $route, $m)) company_respond_collaboration(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/company/reports') company_reports();
    if ($method === 'GET' && $route === '/api/v1/company/notifications') module_list_notifications('company');
    if ($method === 'POST' && $route === '/api/v1/company/notifications/read-all') module_mark_all_notifications_read('company');
    if ($method === 'POST' && preg_match('#^/api/v1/company/notifications/([^/]+)/read$#', $route, $m)) module_mark_notification_read('company', urldecode($m[1]));

    // Institute Module
    if ($method === 'GET' && $route === '/api/v1/institute/overview') institute_overview();
    if ($method === 'GET' && $route === '/api/v1/institute/profile') institute_get_profile();
    if ($method === 'PUT' && $route === '/api/v1/institute/profile') institute_update_profile();
    if ($method === 'GET' && $route === '/api/v1/institute/notifications') module_list_notifications('institution');
    if ($method === 'POST' && $route === '/api/v1/institute/notifications/read-all') module_mark_all_notifications_read('institution');
    if ($method === 'POST' && preg_match('#^/api/v1/institute/notifications/([^/]+)/read$#', $route, $m)) module_mark_notification_read('institution', urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/verification-queue') institute_verification_queue();
    if ($method === 'POST' && $route === '/api/v1/institute/verify') institute_verify_member();
    if ($method === 'POST' && $route === '/api/v1/institute/verify-bulk') institute_bulk_verify();
    if ($method === 'GET' && $route === '/api/v1/institute/posts') institute_list_posts();
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/assign$#', $route, $m)) institute_assign_post(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/review$#', $route, $m)) institute_review_post(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/opportunities/([^/]+)/lifecycle$#', $route, $m)) institute_lifecycle_post(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/trainings/([^/]+)/review$#', $route, $m)) institute_review_post(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/institute/trainings/([^/]+)/lifecycle$#', $route, $m)) institute_lifecycle_post(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/applications') institute_list_applications();
    if ($method === 'POST' && preg_match('#^/api/v1/institute/applications/([^/]+)/follow-up$#', $route, $m)) institute_follow_up_application(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/internships') institute_list_internships();
    if ($method === 'GET' && $route === '/api/v1/institute/student-credentials') institute_student_credentials();
    if ($method === 'GET' && preg_match('#^/api/v1/institute/student-credentials/(document|skill)/([^/]+)/file$#', $route, $m)) institute_download_credential_file($m[1], urldecode($m[2]));
    if ($method === 'POST' && $route === '/api/v1/institute/student-credentials/review') institute_review_credential();
    if ($method === 'GET' && $route === '/api/v1/institute/events-collaborations') institute_events_collaborations();
    if ($method === 'GET' && $route === '/api/v1/institute/collaborations') institute_collaborations();
    if ($method === 'GET' && $route === '/api/v1/institute/faculty-activities') institute_faculty_activities();
    if ($method === 'POST' && $route === '/api/v1/institute/events') institute_create_event();
    if ($method === 'POST' && preg_match('#^/api/v1/institute/events/([^/]+)/clarify$#', $route, $m)) institute_clarify_event(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/institute/reports') institute_reports();

    // Platform Admin Module
    if ($method === 'GET' && $route === '/api/v1/admin/verification-queue') admin_verification_queue();
    if ($method === 'POST' && $route === '/api/v1/admin/verify') admin_verify_org();
    if ($method === 'GET' && $route === '/api/v1/admin/overview') admin_overview();
    if ($method === 'GET' && $route === '/api/v1/admin/users') admin_users();
    if ($method === 'POST' && preg_match('#^/api/v1/admin/users/([^/]+)/access$#', $route, $m)) admin_manage_user_access(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/users/([^/]+)/role$#', $route, $m)) admin_manage_user_role(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/institutions') admin_institutions();
    if ($method === 'GET' && preg_match('#^/api/v1/admin/institutions/([^/]+)$#', $route, $m)) admin_institution_detail(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/institutions/([^/]+)/access$#', $route, $m)) admin_manage_institution_access(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/companies') admin_companies();
    if ($method === 'GET' && preg_match('#^/api/v1/admin/companies/([^/]+)$#', $route, $m)) admin_company_detail(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/companies/([^/]+)/access$#', $route, $m)) admin_manage_company_access(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/opportunities') admin_opportunities();
    if ($method === 'GET' && preg_match('#^/api/v1/admin/opportunities/([^/]+)$#', $route, $m)) admin_opportunity_detail(urldecode($m[1]));
    if ($method === 'POST' && preg_match('#^/api/v1/admin/opportunities/([^/]+)/intervene$#', $route, $m)) admin_intervene_opportunity(urldecode($m[1]));
    if ($method === 'GET' && $route === '/api/v1/admin/applications-placements') admin_applications_placements();
    if ($method === 'GET' && $route === '/api/v1/admin/events-collaborations') admin_events_collaborations();
    if ($method === 'GET' && $route === '/api/v1/admin/documents') admin_documents();
    if ($method === 'GET' && $route === '/api/v1/admin/audit-logs') admin_audit_logs();
    if ($method === 'GET' && $route === '/api/v1/admin/reports') admin_reports();
    if ($method === 'GET' && $route === '/api/v1/admin/notifications') module_list_notifications('admin');
    if ($method === 'POST' && $route === '/api/v1/admin/notifications/read-all') module_mark_all_notifications_read('admin');
    if ($method === 'POST' && preg_match('#^/api/v1/admin/notifications/([^/]+)/read$#', $route, $m)) module_mark_notification_read('admin', urldecode($m[1]));

    send_error(404, 'Endpoint not found.');
} catch (ApiException $e) {
    send_error($e->statusCode, $e->getMessage(), $e->errors);
} catch (Throwable $e) {
    error_log(sprintf(
        '[API 500] %s %s -> %s: %s in %s:%d',
        $method,
        $route,
        get_class($e),
        $e->getMessage(),
        basename($e->getFile()),
        $e->getLine()
    ));
    send_error(500, 'An unexpected server error occurred. Please check your entries and try again.');
}
