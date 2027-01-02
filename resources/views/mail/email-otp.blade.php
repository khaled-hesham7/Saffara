<!doctype html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $action }} | صفارة</title>
</head>
<body style="margin:0;background:#f1f5f4;color:#162c29;font-family:Tahoma,Arial,sans-serif">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl">
        <tr>
            <td align="center" style="padding:28px 12px">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px;background:#ffffff;border:1px solid #dce6e2;border-radius:16px">
                    <tr>
                        <td align="right" dir="rtl" style="padding:28px 24px;font-size:16px;line-height:1.8">
                            <p style="margin:0;color:#08735b;font-size:18px;font-weight:bold">صفارة <span dir="ltr">Saffara</span></p>
                            <h1 style="margin:20px 0 8px;font-size:22px">{{ $action }}</h1>
                            <p style="margin:0">أدخل الرمز التالي في صفارة لإتمام طلبك. الرمز صالح لمدة {{ $duration }} ويُستخدم مرة واحدة فقط.</p>
                            <div dir="ltr" style="margin:22px 0;padding:16px 0;background:#e9f7f1;border-radius:10px;text-align:center;font:bold 32px/1.4 monospace;letter-spacing:5px;color:#09533f">{{ $code }}</div>
                            <p style="margin:0;font-weight:bold">لا تشارك الرمز مع أي شخص، حتى لو قال إنه من فريق صفارة.</p>
                            <p style="margin:12px 0 0;font-size:14px;color:#506461">إذا لم تطلب هذا الرمز، تجاهل الرسالة.</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
