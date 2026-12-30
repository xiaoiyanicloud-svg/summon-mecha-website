(function () {
  'use strict';

  const { el, t, prefix } = Pc;
  const { root, body, link, contact, notice, submit, field, bind, command, send, login, navigation } = PcUI;
  const mode = root.dataset.ref;
  const titles = {
    email_password: t('登录', 'Sign in', 'ログイン'), register: t('注册', 'Register', '新規登録'),
    reset: t('找回密码', 'Recover password', 'パスワード再設定'), link: t('验证新邮箱', 'Verify new email', '新しいメールを認証')
  };
  const consentText = t('我已阅读并同意当前隐私政策及服务条款', 'I accept the current privacy policy and terms.',
    '現在のプライバシーポリシーと利用規約に同意します');
  const password = (name, fresh) => field(fresh ? t('新密码（至少 12 个字符）', 'New password (12+ characters)', '新しいパスワード（12文字以上）')
    : t('密码', 'Password', 'パスワード'), name, 'password',
  { autocomplete: fresh ? 'new-password' : 'current-password', required: true, minlength: fresh ? 12 : 1, maxlength: fresh ? 72 : 256 });
  bind(ctx => {
    const logged = ctx.session_state === 'authenticated';
    const methods = ctx.account?.methods || [];
    const message = ctx.region === 'CN' ? t('国内沿用原有客户账号。微信老用户无法验证时，请联系人工核验，避免重复注册。',
      'Use your existing China account. If a WeChat account cannot be verified, contact support before registering.',
      '中国国内の既存アカウントをご利用ください。WeChat の確認ができない場合は再登録せずにお問い合わせください。')
      : t('国际账号独立管理，不会自动关联国内账号。', 'International accounts are independent of China accounts.',
        '海外アカウントは中国国内のアカウントと別に管理されます。');
    const side = el('aside', { class: 'pc-aside' }, el('strong', {}, Pc.label(ctx.area)), el('p', {}, message));
    for (const [k, path] of Object.entries({ email_password: 'login', register: 'register', reset: 'recover', link: 'link' })) {
      if (k !== mode && methods.includes(k) && logged === (k === 'link')) side.append(link('/account/' + path + '/', titles[k]));
    }
    side.append(contact());
    const panel = el('section');
    body.replaceChildren(el('div', { class: 'pc-split' }, panel, side));
    if (!methods.includes(mode) || logged !== (mode === 'link')) {
      panel.append(logged ? link('/account/', t('客户中心', 'My account', 'マイページ')) :
        notice(t('当前方式暂未开放。', 'This method is unavailable.', '現在この方法は利用できません。'), contact()));
      return;
    }
    const action = { email_password: 'login', register: 'register', reset: 'password-reset', link: 'link' }[mode];
    function render(proving, saved = {}) {
      const form = el('form', { class: 'pc-form' });
      if (proving) {
        form.append(notice(t('如符合条件，请使用本次申请收到的核验信息。请勿分享验证码。',
          'If eligible, enter the verification details sent for this request. Never share your code.',
          '対象となる場合は今回届いた確認情報を入力してください。コードは共有しないでください。')));
        if (mode !== 'register') form.append(field(t('核验编号', 'Verification ID', '確認番号'), 'challenge_ref', 'text',
          { required: true, maxlength: 36, autocomplete: 'off' }));
        form.append(field(t('验证码', 'Verification code', '確認コード'), 'proof', 'password',
          { required: true, minlength: 64, maxlength: 64, autocomplete: 'one-time-code' }));
        if (mode !== 'link') form.append(password('new_credential', true));
      } else {
        if (mode === 'register') form.append(field(t('姓名', 'Name', 'お名前'), 'name', 'text', { required: true, maxlength: 100, autocomplete: 'name' }));
        form.append(field(t('邮箱', 'Email', 'メールアドレス'), 'identifier', 'email', { required: true, maxlength: 254, autocomplete: 'email' }));
        if (['email_password', 'link'].includes(mode)) form.append(password('credential', false));
      }
      if (mode === 'register' || mode === 'link') form.append(el('div', { class: 'pc-tools' },
        link('/privacy.html', t('隐私政策', 'Privacy', 'プライバシー')), link('/terms.html', t('服务条款', 'Terms', '利用規約'))),
      field(consentText + ' · ' + ctx.account.consent_rev, 'consent', 'checkbox', { required: true }));
      form.append(submit(proving ? t('确认', 'Confirm', '確認') : titles[mode]));
      panel.replaceChildren(command(form, async (v, key) => {
        const consent_rev = ctx.account.consent_rev;
        let data;
        if (mode === 'email_password') data = { ...v, method: mode };
        else if (mode === 'reset') data = { ...v, step: proving ? 'confirm' : 'request' };
        else if (mode === 'register') data = { email: saved.identifier || v.identifier, name: saved.name || v.name,
          credential: v.new_credential || null, consent_rev, verification_ref: v.proof || null };
        else {
          delete v.consent;
          data = { ...v, method: 'email', consent_rev };
        }
        const result = await send('auth/' + action, data, mode === 'email_password' ? undefined : key);
        form.reset();
        if (result.next === 'verify') {
          render(true, { name: v.name, identifier: v.identifier });
          return;
        }
        if (mode === 'email_password' || result.linked) {
          const next = new URLSearchParams(location.search).get('next');
          location.replace(prefix() + (navigation.has(next) ? next : '/account/'));
          return;
        }
        panel.replaceChildren(notice(t('已完成，请重新登录。', 'Complete. Sign in again.', '完了しました。ログインしてください。'), login()));
      }));
    }
    render(false);
  });
})();
