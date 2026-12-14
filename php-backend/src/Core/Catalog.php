<?php

declare(strict_types=1);

namespace Portal\Core;

final class Catalog
{
    public const VERIFICATION_STATUSES = [
        'Pending verification',
        'Verified',
        'Needs correction',
        'Rejected',
    ];

    public const PUBLIC_ROLES = ['student', 'faculty', 'company', 'institution'];

    public const STUDY_YEARS = [
        'First Year',
        'Second Year',
        'Third Year',
        'Fourth Year',
        'Fifth Year',
        'Postgraduate Year 1',
        'Postgraduate Year 2',
        'Doctoral / PhD',
    ];

    public const DEFAULT_DEPARTMENTS = [
        'Computer Science & Engineering',
        'Information Technology',
        'Electronics & Communication Engineering',
        'Electrical Engineering',
        'Mechanical Engineering',
        'Civil Engineering',
        'Chemical Engineering',
        'Biotechnology',
        'Mathematics',
        'Physics',
        'Chemistry',
        'Management Studies',
        'Commerce & Economics',
        'Humanities & Social Sciences',
        'Design',
    ];

    public const DEFAULT_COURSES = [
        'B.Tech / B.E.',
        'B.Sc',
        'B.Com',
        'B.A.',
        'BBA',
        'BCA',
        'B.Des',
        'M.Tech / M.E.',
        'M.Sc',
        'MBA',
        'MCA',
        'M.A.',
        'Ph.D.',
        'Diploma',
    ];

    public const FACULTY_DESIGNATIONS = [
        'Professor',
        'Associate Professor',
        'Assistant Professor',
        'Lecturer',
        'Senior Lecturer',
        'Visiting Faculty',
        'Adjunct Faculty',
        'Research Professor',
        'Head of Department',
    ];

    public const DOCUMENT_STATUSES = [
        'Uploaded',
        'Verification Pending',
        'Verified',
        'Action Required',
    ];

    public const CERTIFICATE_STATUSES = [
        'Verification Pending',
        'Verified',
        'Action Required',
    ];

    public const DOCUMENT_TYPES = [
        'Academic Transcript / Marksheet',
        'Enrollment / Bonafide Letter',
        'Government / Student ID',
        'Resume / CV',
        'Internship / Project Letter',
        'Other Supporting Document',
    ];

    public const APPLICATION_STATUSES = [
        'Applied',
        'Under Review',
        'Shortlisted',
        'Interview',
        'Selected',
        'Rejected',
    ];

    public const OPPORTUNITY_TYPES = [
        'Job',
        'Internship',
        'Faculty Internship',
        'Apprenticeship',
        'Industrial Training',
        'FDP',
        'Training / Certification',
        'Workshop',
        'Seminar',
        'Project',
        'Research Project',
        'Consultancy',
        'Mentorship',
        'Live Industry Project',
    ];

    public const DELIVERY_MODES = ['On-site', 'Remote', 'Hybrid'];

    public const EVENT_TYPES = [
        'Guest Lecture',
        'Workshop',
        'Seminar',
        'Technical Event',
        'Training Session',
        'Mentorship',
        'Innovation Challenge',
        'Live Project',
    ];

    public const COLLABORATION_TYPES = [
        'FDP',
        'Training',
        'Workshop',
        'Seminar / Guest Lecture',
        'Research',
        'Consultancy',
        'Mentorship',
        'Live Industry Project',
    ];

    public const FACULTY_COLLABORATION_INTERESTS = [
        'FDPs',
        'Industrial Training',
        'Workshops & Seminars',
        'Emerging-Technology Training',
        'Research Collaboration',
        'Consultancy',
        'Mentorship',
        'Live Industry Projects',
    ];

    public const INTERNSHIP_PROGRESS_STATUSES = [
        'Active',
        'In Progress',
        'Milestone Review',
        'Completed',
        'Withdrawn',
    ];

    public const TRAINING_CATEGORIES = [
        'Course',
        'Certification',
        'Workshop',
        'Mentorship',
        'FDP',
        'Industrial Training',
    ];

    public const BACKLOG_RULES = [
        'No backlog restriction',
        'No active backlogs',
        'Up to 1 active backlog',
        'Up to 2 active backlogs',
    ];

    public const PROFICIENCY_LEVELS = [
        'Foundational',
        'Intermediate',
        'Advanced',
        'Production / Research',
    ];

    public const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD'];

    public static function uploadConfig(): array
    {
        $maxBytes = Env::getInt('UPLOAD_MAX_BYTES', 5 * 1024 * 1024);
        return [
            'maxFileSizeBytes' => $maxBytes,
            'maxFileSizeLabel' => round($maxBytes / (1024 * 1024), 1) . ' MB',
            'allowedExtensions' => ['.pdf', '.png', '.jpg', '.jpeg'],
            'allowedMimeTypes' => ['application/pdf', 'image/png', 'image/jpeg'],
            'description' => 'PDF, PNG, or JPG files up to ' . round($maxBytes / (1024 * 1024), 1) . ' MB.',
        ];
    }

    public static function toArray(): array
    {
        return [
            'studyYears' => self::STUDY_YEARS,
            'departments' => self::DEFAULT_DEPARTMENTS,
            'courses' => self::DEFAULT_COURSES,
            'facultyDesignations' => self::FACULTY_DESIGNATIONS,
            'verificationStatuses' => self::VERIFICATION_STATUSES,
            'documentStatuses' => self::DOCUMENT_STATUSES,
            'certificateStatuses' => self::CERTIFICATE_STATUSES,
            'documentTypes' => self::DOCUMENT_TYPES,
            'applicationStatuses' => self::APPLICATION_STATUSES,
            'opportunityTypes' => self::OPPORTUNITY_TYPES,
            'deliveryModes' => self::DELIVERY_MODES,
            'eventTypes' => self::EVENT_TYPES,
            'collaborationTypes' => self::COLLABORATION_TYPES,
            'facultyCollaborationInterests' => self::FACULTY_COLLABORATION_INTERESTS,
            'internshipProgressStatuses' => self::INTERNSHIP_PROGRESS_STATUSES,
            'trainingCategories' => self::TRAINING_CATEGORIES,
            'backlogRules' => self::BACKLOG_RULES,
            'proficiencyLevels' => self::PROFICIENCY_LEVELS,
            'currencies' => self::CURRENCIES,
            'uploadConfig' => self::uploadConfig(),
        ];
    }
}
