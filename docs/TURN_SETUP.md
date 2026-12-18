# إعداد TURN

## لماذا

WebRTC يحاول أولاً الاتصال المباشر بين الطرفين (عبر STUN). خلف شبكات صارمة أو NAT متماثل أو جدار حماية قد يفشل الاتصال المباشر، وهنا يلزم خادم TURN يعمل كمرحّل.

## الإعداد في المشروع

كل شيء في `js/config.js`:

```js
iceServers: {
  stun: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' }
  ],
  turn: [
    // مثال فقط — ضع بياناتك هنا ولا ترفعها إلى مستودع عام
    // { urls: 'turn:turn.example.com:3478', username: 'USER', credential: 'PASS' },
    // { urls: 'turns:turn.example.com:5349', username: 'USER', credential: 'PASS' }
  ]
}
```

- `getIceServers()` تبني قائمة `iceServers` و**تتجاهل أي خادم TURN بلا اسم مستخدم وكلمة مرور**، فلا يوجد ادّعاء اتصال عبر TURN بمجرد كتابة عنوان.
- `iceDiagnostics()` تعرض في الواجهة (شاشة إنشاء الغرفة والإعدادات) ما هو مُهيّأ فعلاً: عدد خوادم STUN، وهل TURN جاهز ببيانات اعتماد أم لا.
- لا توجد أي بيانات اعتماد داخل الكود.

## تشغيل خادم TURN خاص (coturn) — مثال

```bash
sudo apt install coturn
# /etc/turnserver.conf
listening-port=3478
tls-listening-port=5349
fingerprint
lt-cred-mech
realm=example.com
user=gameuser:strongpassword
# external-ip=<public-ip>
```

ثم أضف في `js/config.js`:

```js
turn: [{ urls: 'turn:turn.example.com:3478', username: 'gameuser', credential: 'strongpassword' }]
```

## كيف تتحقق فعلياً

1. افتح «تشخيص الاتصال» في شاشة إنشاء الغرفة: يجب أن يظهر «TURN: مُهيّأ (١)».
2. جرّب غرفة بين جهازين على شبكتين مختلفتين (مثلاً شبكة الجوال + شبكة المنزل).
3. من `chrome://webrtc-internals` تحقق من وجود `relay` candidate ومن نجاح الاتصال.
4. إن لم يظهر أي `relay` candidate، فبيانات الاعتماد أو الخادم غير صحيح.

## حالة الاختبار في هذا التسليم

**لم يُختبر TURN فعلياً** لأنه لم تتوفر خدمة TURN حقيقية ولا بيانات اعتماد. ما تم التحقق منه:
- غياب أي بيانات اعتماد في الكود.
- أن الخادم بلا بيانات اعتماد يُتجاهل ولا يُدّعى أنه يعمل.
- أن التشخيص يعرض الحالة الحقيقية.

أي ادّعاء بأن TURN يعمل في هذا التسليم غير صحيح.
