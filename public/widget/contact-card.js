/**
 * ANRANST Contact Card (5s trigger)
 * Phase 2: Quick contact options (~8KB)
 */
(function() {
  'use strict';

  var state = null;

  function init(options) {
    state = options;
    render();
  }

  function getI18n() {
    return (state.i18n && state.i18n[state.language]) || {};
  }

  function render() {
    // Remove existing card
    dismiss();

    var i18n = getI18n();
    var welcome = i18n.welcome || 'Need help? Choose a way to contact us:';
    var onlineChatLabel = i18n.onlineChat || 'Online Chat';

    var card = document.createElement('div');
    card.id = 'anranst-contact-card';
    card.style.cssText = [
      'position:fixed',
      'top:50%',
      'right:24px',
      'transform:translateY(-50%)',
      'width:400px',
      'max-width:calc(100vw - 48px)',
      'background:#fff',
      'border-radius:20px',
      'box-shadow:0 12px 40px rgba(0,0,0,0.2)',
      'z-index:99999',
      'font-family:Segoe UI,Microsoft YaHei,PingFang SC,Helvetica Neue,Arial,sans-serif',
      'overflow:hidden',
      'animation:anranst-slide-in 0.3s ease-out',
    ].join(';');

    // Add animation style
    if (!document.getElementById('anranst-card-anim')) {
      var style = document.createElement('style');
      style.id = 'anranst-card-anim';
      style.textContent = '@keyframes anranst-slide-in{from{transform:translateY(20px);opacity:0}to{transform:translateY(0);opacity:1}}';
      document.head.appendChild(style);
    }

    var whatsappUrl = 'https://wa.me/' + state.whatsappNumber + '?text=' + 
      encodeURIComponent('Hi ANRANST, I have a question about: ' + document.title + ' (' + window.location.href + ')');

    card.innerHTML = [
      '<div style="background:' + (state.brandColor || '#2E7DD1') + ';color:#fff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center">',
      '  <div style="font-size:15px;font-weight:600">' + (state.brandName || 'ANRANST') + '</div>',
      '  <button id="anranst-card-close" style="background:none;border:none;color:#fff;cursor:pointer;padding:4px;font-size:18px;line-height:1">×</button>',
      '</div>',
      '<div style="padding:20px">',
      '  <p style="margin:0 0 16px;font-size:14px;color:#333;line-height:1.5">' + welcome + '</p>',
      '  <div style="display:flex;flex-direction:column;gap:10px">',
      '    <button id="anranst-card-chat" style="',
      '      display:flex;align-items:center;gap:10px;padding:12px 16px;border:2px solid ' + (state.brandColor || '#2E7DD1') + ';',
      '      background:' + (state.brandColor || '#2E7DD1') + ';color:#fff;border-radius:10px;cursor:pointer;font-size:14px;font-weight:500',
      '    ">',
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      '      ' + onlineChatLabel,
      '    </button>',
      '    <a href="' + whatsappUrl + '" target="_blank" style="',
      '      display:flex;align-items:center;gap:10px;padding:12px 16px;border:2px solid #25D366;',
      '      background:#fff;color:#25D366;border-radius:10px;cursor:pointer;font-size:14px;font-weight:500;text-decoration:none',
      '    ">',
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413"/></svg>',
      '      WhatsApp',
      '    </a>',
      '    <button id="anranst-card-wechat" style="',
      '      display:flex;align-items:center;gap:10px;padding:12px 16px;border:2px solid #07C160;',
      '      background:#fff;color:#07C160;border-radius:10px;cursor:pointer;font-size:14px;font-weight:500',
      '    ">',
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 2 .837.193c.276-.065.56-.118.849-.164-.056-.354-.087-.715-.087-1.084 0-3.973 3.752-7.193 8.382-7.193.087 0 .173.005.26.006C18.973 4.785 14.795 2.188 8.691 2.188zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.878c-3.85 0-6.972 2.764-6.972 6.174 0 3.411 3.122 6.175 6.972 6.175.854 0 1.674-.14 2.43-.392a.73.73 0 0 1 .596.082l1.58.925a.272.272 0 0 0 .14.045c.133 0 .24-.108.24-.243 0-.06-.023-.12-.038-.177l-.327-1.233a.499.499 0 0 1 .178-.554C23.156 18.399 24 16.728 24 14.87c0-3.41-3.122-6.175-6.974-6.175zm-2.564 3.426c.535 0 .969.44.969.983a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.543.434-.983.969-.983zm5.124 0c.535 0 .969.44.969.983a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.543.434-.983.969-.983z"/></svg>',
      '      WeChat',
      '    </button>',
      '  </div>',
      '</div>',
    ].join('');

    document.body.appendChild(card);

    // Event handlers
    document.getElementById('anranst-card-close').addEventListener('click', function() {
      dismiss();
      if (state.onDismiss) state.onDismiss();
    });

    document.getElementById('anranst-card-chat').addEventListener('click', function() {
      dismiss();
      if (state.onChatClick) state.onChatClick();
    });

    document.getElementById('anranst-card-wechat').addEventListener('click', function() {
      showWechatQR();
    });
  }

  function showWechatQR() {
    // Remove existing QR modal
    var existing = document.getElementById('anranst-wechat-modal');
    if (existing) existing.remove();

    var i18n = getI18n();
    var modal = document.createElement('div');
    modal.id = 'anranst-wechat-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:100000';
    
    modal.innerHTML = [
      '<div style="background:#fff;border-radius:16px;padding:30px;max-width:320px;text-align:center;font-family:Segoe UI,Microsoft YaHei,sans-serif">',
      '  <h3 style="margin:0 0 16px;font-size:18px;color:#333">WeChat</h3>',
      '  <div style="width:200px;height:200px;margin:0 auto 16px;background:#f5f5f5;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden">',
      '    <img src="' + (state.base + (state.wechatQrPath || '/assets/wechat-qr/anranst-wechat-qr.png')) + '" style="width:100%;height:100%;object-fit:contain" onerror="this.style.display=\'none\';this.parentElement.innerHTML=\'<span style=\\\"color:#999;font-size:13px\\\">QR Code</span>\'"/>',
      '  </div>',
      '  <p style="margin:0 0 16px;font-size:14px;color:#666">' + (state.language === 'zh' ? '微信号：' : state.language === 'ru' ? 'WeChat ID: ' : 'WeChat ID: ') + '<strong>' + state.wechatId + '</strong></p>',
      '  <button id="anranst-wechat-copy" style="background:#07C160;color:#fff;border:none;padding:10px 24px;border-radius:8px;cursor:pointer;font-size:14px;margin-bottom:8px">' + (state.language === 'zh' ? '复制微信号' : state.language === 'ru' ? 'Копировать ID' : 'Copy WeChat ID') + '</button>',
      '  <br><button id="anranst-wechat-close" style="background:none;border:none;color:#999;cursor:pointer;font-size:13px;padding:8px">' + (state.language === 'zh' ? '关闭' : state.language === 'ru' ? 'Закрыть' : 'Close') + '</button>',
      '</div>',
    ].join('');

    document.body.appendChild(modal);

    document.getElementById('anranst-wechat-close').addEventListener('click', function() {
      modal.remove();
    });

    document.getElementById('anranst-wechat-copy').addEventListener('click', function() {
      navigator.clipboard.writeText(state.wechatId).then(function() {
        this.textContent = state.language === 'zh' ? '已复制!' : state.language === 'ru' ? 'Скопировано!' : 'Copied!';
        setTimeout(function() { modal.remove(); }, 1500);
      }.bind(this));
    });

    modal.addEventListener('click', function(e) {
      if (e.target === modal) modal.remove();
    });
  }

  function dismiss() {
    var card = document.getElementById('anranst-contact-card');
    if (card) card.remove();
  }

  window.ANRANSTContactCard = {
    init: init,
    dismiss: dismiss,
  };

})();
