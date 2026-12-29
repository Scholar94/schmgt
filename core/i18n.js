// Internationalization (i18n) dictionaries and RTL layout support.
// Covers en-NG, en-GB, en-US, fr (French), and ar (Arabic, RTL).

export const SUPPORTED_LOCALES = [
  { code: 'en-NG', label: 'English (Nigeria)', dir: 'ltr' },
  { code: 'en-GB', label: 'English (UK)', dir: 'ltr' },
  { code: 'en-US', label: 'English (US)', dir: 'ltr' },
  { code: 'fr', label: 'Français (French)', dir: 'ltr' },
  { code: 'ar', label: 'العربية (Arabic · RTL)', dir: 'rtl' }
];

const EN = {
  'nav.dashboard': 'Dashboard',
  'nav.portal': 'My portal',
  'nav.exams': 'My exams',
  'nav.students': 'Students',
  'nav.attendance': 'Attendance',
  'nav.idcards': 'ID cards',
  'nav.scores': 'Score entry',
  'nav.remarks': 'Remarks',
  'nav.results': 'Results',
  'nav.cbt': 'CBT & questions',
  'nav.notes': 'Lesson notes',
  'nav.homework': 'Homework',
  'nav.lms': 'LMS & discussions',
  'nav.timetable': 'Timetable',
  'nav.finance': 'Finance',
  'nav.library': 'Library',
  'nav.operations': 'Operations ERP',
  'nav.notices': 'Notices',
  'nav.documents': 'Documents',
  'nav.analytics': 'Analytics',
  'nav.search': 'Search',
  'nav.setup': 'School setup',
  'nav.people': 'Staff & invitations',
  'nav.backups': 'Backups & data',
  'nav.settings': 'Settings',
  'action.signout': 'Sign out',
  'action.save': 'Save',
  'action.theme': 'Toggle theme',
  'status.offline': 'You are offline. Changes made now will queue on this device.'
};

export const DICTIONARIES = {
  'en-NG': EN,
  'en-GB': EN,
  'en-US': EN,
  fr: {
    'nav.dashboard': 'Tableau de bord',
    'nav.portal': 'Mon portail',
    'nav.exams': 'Mes examens',
    'nav.students': 'Élèves',
    'nav.attendance': 'Présences',
    'nav.idcards': 'Cartes ID',
    'nav.scores': 'Saisie des notes',
    'nav.remarks': 'Appréciations',
    'nav.results': 'Résultats',
    'nav.cbt': 'QCM & Examens',
    'nav.notes': 'Fiches de cours',
    'nav.homework': 'Devoirs',
    'nav.lms': 'LMS & discussions',
    'nav.timetable': 'Emploi du temps',
    'nav.finance': 'Finances',
    'nav.library': 'Bibliothèque',
    'nav.operations': 'Opérations ERP',
    'nav.notices': 'Annonces',
    'nav.documents': 'Documents',
    'nav.analytics': 'Analytique',
    'nav.search': 'Rechercher',
    'nav.setup': 'Configuration',
    'nav.people': 'Personnel & invitations',
    'nav.backups': 'Sauvegardes & données',
    'nav.settings': 'Paramètres',
    'action.signout': 'Déconnexion',
    'action.save': 'Enregistrer',
    'action.theme': 'Changer le thème',
    'status.offline': 'Vous êtes hors ligne. Les modifications seront mises en file d’attente.'
  },
  ar: {
    'nav.dashboard': 'لوحة التحكم',
    'nav.portal': 'بوابتي',
    'nav.exams': 'اختباراتي',
    'nav.students': 'الطلاب',
    'nav.attendance': 'الحضور والغياب',
    'nav.idcards': 'البطاقات',
    'nav.scores': 'إدخال الدرجات',
    'nav.remarks': 'الملاحظات',
    'nav.results': 'النتائج',
    'nav.cbt': 'الاختبارات الإلكترونية',
    'nav.notes': 'خطط الدروس',
    'nav.homework': 'الواجبات',
    'nav.lms': 'التعلم والمناقشات',
    'nav.timetable': 'الجدول الدراسي',
    'nav.finance': 'المالية',
    'nav.library': 'المكتبة',
    'nav.operations': 'العمليات المدرسية',
    'nav.notices': 'الإعلانات',
    'nav.documents': 'المستندات',
    'nav.analytics': 'التحليلات',
    'nav.search': 'بحث',
    'nav.setup': 'إعداد المدرسة',
    'nav.people': 'الموظفون والدعوات',
    'nav.backups': 'النسخ الاحتياطي',
    'nav.settings': 'الإعدادات',
    'action.signout': 'تسجيل الخروج',
    'action.save': 'حفظ',
    'action.theme': 'تبديل المظهر',
    'status.offline': 'أنت غير متصل بالإنترنت. سيتم حفظ التغييرات محليًا ومزامنتها لاحقًا.'
  }
};

export function localeDirection(locale) {
  const hit = SUPPORTED_LOCALES.find(l => l.code === locale);
  if (hit) return hit.dir;
  return String(locale || '').toLowerCase().startsWith('ar') ? 'rtl' : 'ltr';
}

export function t(key, locale = 'en-NG', fallback = '') {
  const dict = DICTIONARIES[locale] || DICTIONARIES[String(locale || '').split('-')[0]] || EN;
  return dict[key] || EN[key] || fallback || key;
}

export function formatNumber(value, locale = 'en-NG') {
  try { return new Intl.NumberFormat(locale).format(value); }
  catch { return String(value); }
}
