# POS SaaS – Web test expectation fix

## السبب

اختبارات `apps/web/tests/App.test.tsx` كانت ما زالت تتوقع تسمية `المخزون` في عناصر واجهة المخزن، بينما الاسم المعتمد في الواجهة الحالية هو `المخزن`. نتج عن ذلك فشل 3 assertions في اختبار `Dashboard App` رغم أن التطبيق نفسه يُظهر الاسم الجديد.

## التطبيق

انسخ الملف الموجود داخل هذا الـ patch إلى نفس المسار في مشروعك:

`apps/web/tests/App.test.tsx`

واستبدل الملف القديم به. لا توجد تغييرات في منطق التطبيق أو قاعدة البيانات أو migrations.

## التحقق

بعد تطبيق الملف شغّل:

```powershell
pnpm --filter web test
```

ثم:

```powershell
pnpm -r typecheck
```
