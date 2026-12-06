import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Locale = 'ar' | 'en';

const messages: Record<string, string> = {
  'أصناف منخفضة الرصيد ضمن المحمّل': 'Low-stock items in loaded results',
  'أصناف لها رصيد ضمن المحمّل': 'Items with stock in loaded results',
  'استلام تحويل من فرع آخر': 'Transfer received from another branch',
  'إرسال تحويل إلى فرع آخر': 'Transfer sent to another branch',
  'إعادة المحاولة': 'Retry',
  'جارٍ تحميل أصناف الفرع...': 'Loading branch items...',
  'تحميل المزيد من الأصناف': 'Load more items',
  'لا توجد أصناف مخزنية متاحة في هذا الفرع.': 'No inventory items are available at this branch.',
  'إضافة فئة': 'Add category',
  'اسم الفئة': 'Category name',
  'كود الفئة': 'Category code',
  'الفئة نشطة': 'Category is active',
  'تمت إضافة الفئة.': 'Category added.',
  'تم حفظ تعديلات الفئة': 'Category changes saved.',
  'حفظ تعديلات الفئة': 'Save category changes',
  صفحة: 'Page',
  السابق: 'Previous',
  التالي: 'Next',
  'عدد النتائج في الصفحة': 'Results on this page',
  'عدد البنود في الصفحة': 'Items on this page',
  'عدد الحركات في الصفحة': 'Movements on this page',
  'إجمالي الفئات': 'Total categories',
  'إجمالي السجلات': 'Total records',
  'التنقل بين صفحات المنتجات': 'Product page navigation',
  'التنقل بين صفحات الفئات': 'Category page navigation',

  'تأكيد التحويل الذري': 'Confirm atomic transfer',
  'رقم إذن التحويل أو ملاحظات...': 'Transfer order reference or notes...',
  'ملاحظات التحويل': 'Transfer notes',
  'سبب الجرد أو رقم أمر الجرد...': 'Count reason or count order number...',
  'ملاحظات الجلسة': 'Session notes',
  'بدء جلسة جرد': 'Start count session',
  'إرسال الجرد للمراجعة': 'Submit count for review',
  'الكمية الفعلية': 'Counted quantity',
  'إجمالي البنود': 'total lines',
  'بند تم حصره': 'lines counted',
  'رصيد اللقطة:': 'Snapshot balance:',
  'لقطة الرصيد:': 'Stock snapshot:',
  'ملاحظة المراجع:': 'Reviewer note:',
  مرجع: 'Reference',
  'تصدير آخر 100 حركة CSV': 'Export latest 100 movements (CSV)',
  'يتم تسجيل الخصم من الفرع المصدر والإضافة للفرع المستلم في معاملة واحدة.':
    'The source deduction and destination addition are recorded in one transaction.',
  'لا توجد جلسات جرد مسجلة.': 'No count sessions recorded.',
  'لا توجد جلسات جرد بانتظار المراجعة.': 'No count sessions awaiting review.',
  'لا توجد تفاصيل إضافية لهذه العملية.': 'No additional details for this operation.',
  'لا توجد تحويلات مسجلة لهذا الفرع.': 'No transfers recorded for this branch.',
  'لا توجد أحداث تدقيق لهذا الفرع.': 'No audit events for this branch.',
  'كل جلسة تبدأ بلقطة ثابتة للمخزون الحالي':
    'Each session starts with a fixed snapshot of current stock.',
  'جلسات الجرد معروضة للمراجعة. الاعتماد متاح للمستخدمين المخوّلين على الفرع.':
    'Count sessions are available for review. Approval is restricted to authorized users for this branch.',
  'جلسات الجرد': 'Stock count sessions',
  'جارٍ تحميل سجل التدقيق...': 'Loading audit log...',
  'جارٍ تحميل جلسات الجرد...': 'Loading count sessions...',
  'جارٍ تحميل الطلبات...': 'Loading requests...',
  'جارٍ تحميل التحويلات...': 'Loading transfers...',
  'جارٍ تحميل البنود...': 'Loading lines...',
  'تسجيل طلب التسوية متاح للمالك والمدير ومسؤول المخزون.':
    'Submitting adjustment requests is available to owners, admins and inventory users.',
  'بنود الجلسة': 'Session lines',
  'التحويلات التي يكون الفرع الحالي مصدرًا أو مستلمًا فيها':
    'Transfers where this branch is the source or destination',
  'اختر صنفًا من مخزون الفرع الحالي': 'Select an item from the current branch stock',
  'اختر الفرع المستلم': 'Select destination branch',
  'إنشاء تحويل بين الفروع': 'Create inter-branch transfer',
  'آخر التحويلات': 'Latest transfers',
  'يتم تحديث الرصيد تلقائيًا مع حفظ الحركة':
    'The balance is updated automatically when a movement is saved.',
  'هالك أو تالف': 'Waste or damaged',
  'نوع الحركة': 'Movement type',
  'مرتجع إلى المخزون': 'Return to stock',
  'لا يوجد فرع متاح': 'No branch available',
  'لا توجد حركات مسجلة لهذا الفرع بعد.': 'No movements have been recorded for this branch yet.',
  'لا توجد أصناف مخزنية للعرض': 'No inventory-tracked items to display',
  'كيف يتم الحفاظ على دقة الرصيد؟': 'How is stock accuracy maintained?',
  'سجل حركات المخزون': 'Inventory movement history',
  'رصيد افتتاحي': 'Opening balance',
  'جارٍ تحميل سجل الحركات...': 'Loading movement history...',
  'جارٍ تحميل الأرصدة...': 'Loading balances...',
  'تسجيل حركة جديدة': 'Record a new movement',
  المنتج: 'Product',
  'استلام توريد': 'Receive stock',
  'إعادة إرسال نفس العملية بمفتاحها لا يكرر خصم أو إضافة الكمية.':
    'Resubmitting the same operation key will not repeat the stock change.',
  'آخر 30 حركة مسجلة لهذا الفرع': 'Latest 30 movements for this branch',
  'تعديل التصنيف': 'Edit category',
  'تعديل المنتج': 'Edit product',
  'إنشاء تصنيف': 'Create category',
  'تنظيم التصنيفات حسب نوع النشاط': 'Organize categories by business type',
  'تحديث البيانات': 'Refreshing data',
  'جارٍ التحميل...': 'Loading...',
  'تحميل المزيد': 'Load more',
  'لا توجد منتجات مضافة لهذا النشاط حتى الآن. أضف أول منتج من النموذج.':
    'No products exist for this business type yet. Add the first product using the form.',
  'منتج في الصفحة الحالية': 'products on this page',
  'أنواع إضافية': 'Additional variants',
  'بدون كود منتج': 'No product code',
  'لا توجد تصنيفات مضافة بعد.': 'No categories have been added yet.',
  'جارٍ تحميل المنتجات...': 'Loading products...',
  'جارٍ تحميل التصنيفات...': 'Loading categories...',
  'تنظيم المنتجات حسب نوع النشاط': 'Organize products by business type',
  'المنتج نشط': 'Product is active',
  اختياري: 'Optional',
  'إنشاء سجل منتج جديد': 'Create a new product record',
  'أنشئ تصنيفًا لتنظيم الكتالوج': 'Create a category to organize the catalog',
  'المدفوعات والمزامنة': 'Payments & synchronization',
  'المبيعات ونقطة البيع': 'Sales & point of sale',
  'الشركات والفروع والصلاحيات': 'Companies, branches & permissions',
  'تصنيفات المنتجات والمنتجات والأنواع وتجهيز الأسعار':
    'Product categories, products, variants and pricing setup',
  'وسائل الدفع ومزامنة البيانات عند انقطاع الإنترنت':
    'Payment methods and data synchronization during connectivity loss',
  'إدارة الطلبات والمبيعات والمرتجعات وجلسات الخزينة':
    'Manage orders, sales, returns and cash sessions',
  'دفتر حركة المخزون': 'Inventory movement ledger',
  'أرصدة الفروع وحركات الاستلام والصرف والتسويات':
    'Branch balances, receipts, issues and adjustments',
  'إدارة أرصدة الفروع': 'Manage branch stock',
  'نطاق المرحلة': 'Phase scope',
  لاحقًا: 'Coming later',
  'قيد التنفيذ': 'In progress',
  'الأساس جاهز': 'Foundation ready',
  'المرحلة الحالية': 'Current phase',
  'مكوّنات المنصة': 'Platform components',
  'خريطة مراحل التطوير': 'Development roadmap',
  'وحدات المنصة': 'Platform modules',
  'مطاعم ومتاجر': 'Restaurants & retail',
  'نظام نقاط بيع موحّد': 'Unified point-of-sale system',
  'نظام موحّد لإدارة أعمالك': 'Unified business management',
  'إدارة أعمالك من مكان واحد.': 'Manage your business from one place.',
  'مساحة العمل / نظرة عامة': 'Workspace / Overview',
  'البحث عن منتج': 'Search products',
  'حفظ التصنيف': 'Save category',
  'حفظ المنتج': 'Save product',
  'يمكنك استعراض الأرصدة والحركات. تسجيل الحركات وتعديل حدود التنبيه متاحان للمالك والمدير ومسؤول المخزون.':
    'You can view stock and movements. Recording movements and changing reorder levels requires inventory permissions.',
  'يمكنك استعراض البيانات، لكن إضافة المنتجات والتصنيفات متاحة للمالك والمدير فقط.':
    'You can view catalog data. Creating products and categories is restricted to owners and admins.',
  'تُسجّل كل عملية في سجل المخزون مع تحقق الصلاحيات ومنع تكرار التنفيذ.':
    'Each operation is recorded in the inventory ledger with permission checks and idempotency.',
  'أقسام الكتالوج': 'Catalog sections',
  'أقسام إدارة المخزون': 'Inventory sections',
  'أنشئ طلبات التسوية وتابع الموافقات المعلقة دون تغيير الرصيد قبل الاعتماد.':
    'Create adjustment requests and follow pending approvals. Stock is not changed before approval.',
  'إدارة تسويات المخزون': 'Stock adjustments',
  'ابحث باسم المنتج أو الكود...': 'Search product name or code...',
  'مساحة العمل / المخزون': 'Workspace / Inventory',
  'مساحة العمل / الكتالوج': 'Workspace / Catalog',
  'اعتماد وتسوية': 'Approve & reconcile',
  'مستخدم مخوّل': 'Authorized user',
  'التصنيف نشط': 'Category is active',
  'كود التصنيف': 'Category code',
  'اسم التصنيف': 'Category name',
  إغلاق: 'Close',
  تعديل: 'Edit',
  'غير نشط': 'Inactive',
  نشط: 'Active',
  'حفظ تعديلات التصنيف': 'Save category changes',
  'حفظ تعديلات المنتج': 'Save product changes',
  'حفظ التعديلات': 'Save changes',
  'تتبع الكمية بالمخزون': 'Track stock quantity',
  'يمكن ربط المنتج بأكثر من فئة في نفس الوقت.':
    'A product can belong to multiple categories at the same time.',
  'الفئات المرتبط بها المنتج': 'Product categories',
  'وحدة القياس': 'Unit of measure',
  الباركود: 'Barcode',
  'كود المنتج': 'Product code',
  'وصف المنتج': 'Product description',
  'اسم المنتج': 'Product name',
  'إضافة تصنيف': 'Add category',
  'إضافة منتج': 'Add product',
  التصنيفات: 'Categories',
  المنتجات: 'Products',
  'أضف المنتجات ونظّمها في تصنيفات واضحة، مع اختيار نوع النشاط.':
    'Add products and organize them into clear categories by business type.',
  'أحداث التحويلات والجرد واعتماد التسويات لهذا الفرع':
    'Transfers, counts and adjustment approvals for this branch',
  'اعتماد الجرد ينفذ كل فروقات الرصيد داخل معاملة واحدة':
    'Approving a count posts all stock differences in one transaction',
  'جلسات الجرد المرسلة': 'Submitted stock counts',
  'جارٍ إرسال الطلب...': 'Submitting request...',
  'لن يتغير الرصيد إلا بعد اعتماد الطلب من مستخدم مخوّل، ولا يمكن لمقدم الطلب اعتماد طلبه بنفسه.':
    'Stock changes only after an authorized reviewer approves the request. The requester cannot approve their own request.',
  'اكتب سببًا واضحًا للتسوية...': 'Enter a clear reason for this adjustment...',
  'خصم من المخزون': 'Decrease stock',
  'إضافة للمخزون': 'Increase stock',
  'اختر الصنف': 'Select item',
  'ستظهر طلبات التسوية هنا بمجرد إرسالها للمراجعة.': 'Requests will appear here after submission.',
  'لا توجد طلبات معلقة': 'No pending requests',
  'أنت مقدم الطلب — لا يمكنك اعتماده بنفسك':
    'You submitted this request and cannot approve it yourself',
  'أرسل طلبًا لإضافة كمية أو خصمها بعد توضيح السبب':
    'Request a stock increase or decrease and provide a reason',
  'إنشاء طلب تسوية': 'Create adjustment request',
  'الطلبات التي تنتظر مراجعة مستخدم مخوّل للفرع الحالي':
    'Requests awaiting review by an authorized branch user',
  'طلبات التسوية المعلقة': 'Pending adjustment requests',
  'الرصيد الحالي في الفرع المحدد': 'Current balance in selected branch',
  'أرصدة المنتجات': 'Product balances',
  'أصناف لها رصيد متاح': 'Items in stock',
  'أصناف عند حد التنبيه': 'Items at reorder level',
  'بنود المخزون المعروضة': 'Visible stock items',
  'تابع أرصدة كل فرع، وسجّل التوريدات والمرتجعات والهالك، واطلب اعتماد تسويات المخزون.':
    'Track each branch stock, receipts, returns, waste and adjustment approvals.',
  'المرحلة 4B': 'Phase 4B',
  'لوحة التحكم': 'Dashboard',
  'نقطة البيع': 'Point of sale',
  'الطلبات والمبيعات': 'Orders & sales',
  'المنتجات والكتالوج': 'Products & catalog',
  المخزن: 'Warehouse',
  المخازن: 'Warehouses',
  'إدارة المخزن': 'Warehouse management',
  'إدارة المخازن': 'Warehouses management',
  'مساحة العمل / المخزن': 'Workspace / Warehouse',
  'مساحة العمل / المخازن': 'Workspace / Warehouses',
  'أقسام إدارة المخزن': 'Warehouse sections',
  'حركات المخزن': 'Warehouse movements',
  'سجل الحركات مرتبًا من الأحدث إلى الأقدم مع تحميل تدريجي':
    'Movement history, newest first, loaded incrementally',
  'تحديث سجل الحركات': 'Refresh movement history',
  'عدد الحركات المحملة': 'Loaded movements',
  'تم عرض كل الحركات': 'All movements loaded',
  'مؤشر صفحة الحركات غير صالح.': 'Invalid movement page cursor.',
  'الشركات والفروع': 'Companies & branches',
  'المستخدمون والصلاحيات': 'Users & permissions',
  المدفوعات: 'Payments',
  الطابعات: 'Printers',
  الإعدادات: 'Settings',
  'القائمة الرئيسية': 'Main menu',
  'إدارة المطاعم والمتاجر': 'Restaurant & retail management',
  'مساحة العمل': 'Workspace',
  'حساب مسجل الدخول': 'Signed-in account',
  'تسجيل الخروج': 'Sign out',
  'إدارة المخزون': 'Inventory management',
  الفرع: 'Branch',
  'نوع النشاط': 'Business type',
  مطاعم: 'Restaurants',
  متاجر: 'Retail',
  'الأرصدة والحركات': 'Stock & movements',
  'تسجيل حركة': 'Record movement',
  التسوية: 'Adjustments',
  'التحويلات والجرد والمراجعة': 'Transfers, counts & review',
  التحويلات: 'Transfers',
  'الجرد الفعلي': 'Physical counts',
  'طلبات الاعتماد': 'Approvals',
  'سجل التدقيق': 'Audit log',
  'سجل العمليات': 'Activity history',
  'جارٍ تحميل سجل العمليات...': 'Loading activity history...',
  'لا توجد عمليات مسجلة لهذا الفرع.': 'No activities recorded for this branch.',
  'طلب تسوية رصيد': 'Request stock adjustment',
  'الطلبات المعلقة': 'Pending requests',
  الصنف: 'Item',
  'نوع التسوية': 'Adjustment type',
  إضافة: 'Increase',
  خصم: 'Decrease',
  الكمية: 'Quantity',
  'سبب التسوية': 'Reason',
  'إرسال طلب التسوية': 'Submit adjustment request',
  'بانتظار الموافقة': 'Awaiting approval',
  اعتماد: 'Approve',
  رفض: 'Reject',
  'ملاحظة المراجع (اختياري)': 'Reviewer note (optional)',
  'تم تحميل الطلبات': 'Requests loaded',
  'لا توجد طلبات تسوية معلقة.': 'No pending adjustment requests.',
  'لا يمكن لمقدم الطلب اعتماد طلبه بنفسه.': 'The requester cannot approve their own request.',
  'لا تملك صلاحية اعتماد طلبات هذا الفرع.':
    'You are not allowed to approve requests for this branch.',
  'تفاصيل الطلب': 'Request details',
  'مقدم الطلب': 'Requested by',
  'تاريخ الطلب': 'Request date',
  'الرصيد الحالي': 'Current balance',
  'الفرع المستلم': 'Destination branch',
  ملاحظات: 'Notes',
  'سبب العملية': 'Reason',
  'بانتظار المراجعة': 'Pending review',
  'مراجعة طلبات التسوية': 'Review adjustment requests',
  'عرض سجل التدقيق': 'View audit log',
  'إدارة طلبات التسوية': 'Manage adjustment requests',
  'عمليات المخزون المتقدمة': 'Advanced inventory operations',
  'قيد الإدخال': 'Draft',
  'مرفوض — يحتاج تعديلًا': 'Rejected — changes required',
  'تمت التسوية': 'Reconciled',
  'تمت الموافقة': 'Approved',
  جلسة: 'Session',
  بند: 'line',
  'استخدم حتى 3 خانات عشرية حسب وحدة قياس المنتج.':
    'Use up to 3 decimal places according to the product unit.',
  'تأكد من تفعيل تتبع المخزون للمنتج في الكتالوج، أو سجّل رصيدًا افتتاحيًا أو أول استلام.':
    'Enable inventory tracking for the product in the catalog, or record an opening balance or first receipt.',
  'إجمالي المبيعات اليوم': 'Total sales today',
  'الطلبات النشطة': 'Active orders',
  'المنتجات النشطة': 'Active products',
  'حالة المزامنة': 'Synchronization status',
  'ستظهر بعد تنفيذ وحدة المبيعات': 'Available after the sales module is implemented',
  'وحدة الطلبات لم تُنفذ بعد': 'The orders module is not implemented yet',
  'متاحة داخل الكتالوج': 'Available in the catalog',
  'محرك المزامنة ضمن مرحلة لاحقة': 'The synchronization engine is planned for a later phase',
  'إدارة الشركات والفروع وتحديد صلاحيات المستخدمين':
    'Manage companies, branches and user permissions',
  'ابدأ بإضافة منتجاتك وتنظيم أرصدتها، ثم جهّز باقي وحدات التشغيل حسب احتياج نشاطك.':
    'Start by adding products and organizing stock, then prepare the remaining operational modules for your business.',
  'فتح المنتجات والكتالوج': 'Open products & catalog',
  'المرحلة الرابعة قيد التنفيذ': 'Phase four in progress',
  'مستخدم مسجل': 'Signed-in user',
  'وضع التطوير · المزامنة غير مفعّلة حاليًا':
    'Development mode · synchronization is currently disabled',
  'اختيار الشركة': 'Select company',
  'هذه الوحدة لم تُفعّل بعد': 'This module is not enabled yet',
  'الفرع الرئيسي': 'Main branch',
  منتج: 'Product',
  'منتج غير متاح': 'Unavailable product',
  'بدون كود': 'No code',
  'كود:': 'Code:',
  'آخر حركة:': 'Last movement:',
  'أقل من حد التنبيه': 'Below reorder level',
  'الرصيد مناسب': 'Stock level is healthy',
  'لم يحدد حد تنبيه': 'No reorder level set',
  'حد التنبيه': 'Reorder level',
  حفظ: 'Save',
  'حركة مخزون': 'Inventory movement',
  'تحديث الأرصدة': 'Refresh balances',
  'الأصناف عند حد التنبيه': 'Items at reorder level',
  'تسجيل الحركة وتحديث الرصيد': 'Record movement and update balance',
  'جارٍ تسجيل الحركة...': 'Recording movement...',
  'رقم فاتورة أو سبب التسوية...': 'Invoice number or adjustment reason...',
  'جارٍ الحفظ...': 'Saving...',
  'تمت إضافة المنتج.': 'Product added.',
  'تمت إضافة التصنيف.': 'Category added.',
  'اكتب أحرفًا إنجليزية صغيرة وأرقامًا، واستخدم الشرطة للفصل بين الكلمات.':
    'Use lowercase English letters and numbers, with hyphens between words.',
  بحث: 'Search',
  قطعة: 'piece',
  كجم: 'kg',
  جم: 'g',
  لتر: 'liter',
  مل: 'ml',
  صندوق: 'box',
  عبوة: 'pack',
  مخزون: 'Inventory',
  'سجّل حركة جديدة مع حفظ الحركة وتحديث الرصيد تلقائيًا':
    'Record a movement and update the balance automatically.',
  'كل عملية تُحفظ كسجل مستقل لا يمكن تعديله أو حذفه. الرصيد يُحدّث داخل نفس معاملة قاعدة البيانات، ولا يُسمح بالصرف الذي يؤدي إلى رصيد سالب.':
    'Each movement is stored as an immutable ledger entry. The balance is updated in the same database transaction, and stock cannot be reduced below zero.',
  'أدخل كمية أكبر من صفر وبحد أقصى 3 خانات عشرية.':
    'Enter a quantity greater than zero with up to 3 decimal places.',
  'حد التنبيه يجب ألا يكون سالبًا وبحد أقصى 3 خانات عشرية.':
    'Reorder level must be non-negative with up to 3 decimal places.',
  'تم حفظ حد التنبيه للمخزون.': 'Inventory reorder level saved.',
  'تم تسجيل حركة المخزون وتحديث الرصيد.': 'Inventory movement recorded and balance updated.',
  'تم التعرف على العملية السابقة؛ لم يتم تكرار الحركة.':
    'This operation was already processed; no duplicate movement was created.',
  'الكمية يجب أن تكون أكبر من صفر وبحد أقصى 3 خانات عشرية.':
    'Quantity must be greater than zero with up to 3 decimal places.',
  'لا توجد حركة بعد': 'No movement yet',
  'كود المنتج:': 'Product code:',
  'وحدة القياس:': 'Unit:',
  المبيعات: 'Sales',
  'لا توجد بيانات للعرض': 'No data to display',
  فرع: 'Branch',
  'تم حفظ تعديلات المنتج': 'Product changes saved.',
  'تم حفظ تعديلات التصنيف': 'Category changes saved.',
  'إنشاء تصنيف لتنظيم الكتالوج': 'Create a category to organize the catalog',
  فئة: 'Category',
  الفئات: 'Categories',
  التصنيف: 'Category',
  'الصنف / الصنف الفرعي': 'Item / variant',
  الكميات: 'Quantities',
  'جارٍ تسجيل التحويل...': 'Recording transfer...',
  'تم تسجيل التحويل وتحديث رصيد الفرعين ذريًا.':
    'Transfer recorded and both branch balances updated atomically.',
  'تم إنشاء جلسة الجرد وحفظ لقطة الرصيد الحالية.':
    'Count session created and current balance snapshot saved.',
  'تم حفظ الكمية الفعلية.': 'Counted quantity saved.',
  'تم إرسال الجرد للمراجعة والاعتماد.': 'Count submitted for review and approval.',
  'تم اعتماد الجرد وتسوية الفروقات.': 'Count approved and differences reconciled.',
  'تم رفض الجرد وإعادته لمقدمه.': 'Count rejected and returned to its submitter.',
  'تم إرسال طلب التسوية للموافقة. لم يتغير الرصيد بعد.':
    'Adjustment request submitted for approval. Stock has not changed yet.',
  'تم اعتماد التسوية وتطبيقها على الرصيد.': 'Adjustment approved and applied to stock.',
  'تم رفض طلب التسوية.': 'Adjustment request rejected.',
  'أدخل كمية فعلية صحيحة (صفر أو أكثر وبحد أقصى 3 خانات عشرية).':
    'Enter a valid counted quantity (zero or greater, up to 3 decimal places).',
  'راجع كمية التحويل؛ يجب أن تكون موجبة ولا تتجاوز رصيد الفرع وبحد أقصى 3 خانات عشرية.':
    'Check the transfer quantity. It must be positive, no greater than the branch balance, and have up to 3 decimal places.',
  'حدد ما إذا كانت التسوية إضافة أم صرفًا.':
    'Choose whether the adjustment increases or decreases stock.',
  'لا يمكن تحديد اتجاه يدوي لهذا النوع من الحركة.':
    'A manual direction cannot be set for this movement type.',
  'لا يمكن تنفيذ الحركة: راجع الرصيد المتاح وحالة المنتج وتتبع المخزون.':
    'Movement cannot be completed. Check available stock, product status and inventory tracking.',
  'تعذر تنفيذ العملية. راجع صلاحياتك واتصال الخادم.':
    'The operation failed. Check your permissions and server connection.',
  'تعذر تحميل الفروع المتاحة لحسابك.': 'Could not load the branches available to your account.',
  'لا يوجد فرع نشط متاح لحسابك. اطلب من مسؤول الشركة إضافتك إلى فرع.':
    'No active branch is available to your account. Ask a company administrator to assign you to a branch.',
  'اختر المنتج': 'Select a product',
  'لا توجد منتجات قابلة للتتبع': 'No inventory-tracked products available',
  الرصيد: 'Balance',
  'اعتماد تسوية رصيد': 'Approve stock adjustment',
  'رفض تسوية رصيد': 'Reject stock adjustment',
  'اعتماد الجرد': 'Approve stock count',
  'رفض الجرد': 'Reject stock count',
  'تسوية فروقات الجرد': 'Reconcile stock count differences',
  'اعتماد ذاتي باستثناء مشرف المنصة': 'Platform super-admin self-approval override',
  'استلام تحويل': 'Receive transfer',
  'تحويل مخزون': 'Stock transfer',
  'رقم حركة المخزون': 'Inventory movement ID',
  'ملاحظة المراجع': 'Reviewer note',
  'اعتماد ذاتي بصلاحية مشرف المنصة': 'Self-approved by platform super admin',
  'اعتمد بواسطة': 'Approved by',
  'أرسل بواسطة': 'Submitted by',
  'عدد بنود الجرد': 'Stock count lines',
  'عدد البنود المتغيرة': 'Changed lines',
  'وقت حفظ لقطة الرصيد': 'Stock snapshot time',
  'وقت التسوية': 'Reconciliation time',
  'فرق الكمية': 'Quantity difference',
  'معرّف المنتج': 'Product ID',
  'الفرع المصدر': 'Source branch',
  نعم: 'Yes',
  لا: 'No',
  'تعذر تصدير سجل الحركات.': 'Could not export the movement history.',
  'تعذر التصدير.': 'Export failed.',
  المتاح: 'Available',
  'جارٍ الإنشاء...': 'Creating...',
  'اختر جلسة جرد لعرض الأصناف': 'Select a count session to view its items',
  'ملاحظة اختيارية': 'Optional note',
  'جارٍ الإرسال...': 'Submitting...',
  'اختر صنفًا وأدخل كمية صحيحة وسببًا واضحًا للتسوية.':
    'Select an item, enter a valid quantity and provide a clear adjustment reason.',
  'فرع المصدر': 'Source branch',
  'فرع الاستلام': 'Receiving branch',
  'تعديل المنتج:': 'Edit product:',
  'إغلاق التعديل': 'Close editor',
  'جارٍ حفظ التعديلات...': 'Saving changes...',
  الفئة: 'Category',
  'نوع إضافي': 'additional variant',
  الفروع: 'Branches',
  'تُسجّل كل حركة في دفتر مستقل، ويُحدّث رصيد الفرع داخل نفس معاملة قاعدة البيانات لمنع الصرف الزائد وتكرار العمليات.':
    'Each movement is recorded in a separate ledger entry, and the branch balance is updated in the same database transaction to prevent overspending and duplicate operations.',
  'ابحث باسم المنتج...': 'Search by product name...',
  'ملاحظة مراجعة الطلب': 'Request review note',
};

interface LocaleContextValue {
  locale: Locale;
  direction: 'rtl' | 'ltr';
  setLocale: (locale: Locale) => void;
  t: (value: string) => string;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'ar',
  direction: 'rtl',
  setLocale: () => undefined,
  t: (value) => value,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      return localStorage.getItem('pos.locale') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem('pos.locale', next);
    } catch {
      // Private browsing or storage restrictions should not break the app.
    }
  };

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.locale = locale;
  }, [locale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      direction: locale === 'ar' ? 'rtl' : 'ltr',
      setLocale,
      t: (text) => (locale === 'ar' ? text : (messages[text] ?? text)),
    }),
    [locale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}
