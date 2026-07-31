/**
 * ANRANST Chat Widget Loader
 * Phase 1: Timer + language detection + page context (~2KB)
 * 
 * Usage: <script async src="widget-loader.js" data-site-id="xxx"></script>
 */
(function() {
  'use strict';

  var SITE_ID = document.currentScript.getAttribute('data-site-id');
  var CHAT_BASE = document.currentScript.src.replace('/widget/widget-loader.js', '');
  
  if (!SITE_ID) {
    console.warn('[ANRANST Chat] Missing data-site-id');
    return;
  }

  // State
  var pageActiveTime = 0;
  var siteActiveTime = 0;
  var isVisible = !document.hidden;
  var cardShown = false;
  var chatShown = false;
  var cardDismissed = false;
  var config = null;
  var language = 'en';
  var sessionToken = null;
  var conversationId = null;
  var cardCooldown = false;

  // Detect language from page
  function detectLanguage() {
    var htmlLang = document.documentElement.lang || '';
    var path = window.location.pathname;
    
    if (htmlLang.startsWith('zh') || path === '/' || (path.indexOf('/en/') === -1 && path.indexOf('/ru/') === -1 && !htmlLang)) {
      language = 'zh';
    } else if (htmlLang.startsWith('ru') || path.indexOf('/ru/') !== -1) {
      language = 'ru';
    } else {
      language = 'en';
    }
    return language;
  }

  // Timer: accumulate active time
  function tick() {
    if (isVisible && !document.hidden) {
      pageActiveTime++;
      siteActiveTime++;
      
      var trigger = (config && config.settings && config.settings.trigger) || { cardDelaySec: 5, chatDelaySec: 30 };
      
      if (!cardShown && !cardDismissed && !chatShown && pageActiveTime >= trigger.cardDelaySec) {
        showContactCard();
      }
      
      if (!chatShown && siteActiveTime >= trigger.chatDelaySec) {
        showChatWindow('auto_30s');
      }
    }
  }

  // Visibility tracking
  document.addEventListener('visibilitychange', function() {
    isVisible = !document.hidden;
  });
  
  // Cross-page session persistence
  function loadSession() {
    try {
      sessionToken = sessionStorage.getItem('anranst_chat_token');
      conversationId = sessionStorage.getItem('anranst_chat_conv');
      siteActiveTime = parseInt(sessionStorage.getItem('anranst_chat_time') || '0', 10);
      cardDismissed = sessionStorage.getItem('anranst_chat_dismissed') === '1';
    } catch(e) {}
  }

  function saveSession() {
    try {
      if (sessionToken) sessionStorage.setItem('anranst_chat_token', sessionToken);
      if (conversationId) sessionStorage.setItem('anranst_chat_conv', conversationId);
      sessionStorage.setItem('anranst_chat_time', siteActiveTime.toString());
      if (cardDismissed) sessionStorage.setItem('anranst_chat_dismissed', '1');
    } catch(e) {}
  }

  // Save time periodically
  setInterval(saveSession, 5000);

  // Update page context on navigation
  function updatePageContext() {
    if (!sessionToken) return;
    fetch(CHAT_BASE + '/api/page-context', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: sessionToken,
        page_url: window.location.pathname,
        page_title: document.title,
      }),
    }).catch(function() {});
  }

  // Load config
  function loadConfig() {
    fetch(CHAT_BASE + '/api/config/' + SITE_ID)
      .then(function(r) { return r.json(); })
      .then(function(data) {
        config = data;
        if (config && config.settings) {
          detectLanguage();
          startTimer();
          ensureSession();
        }
      })
      .catch(function(err) {
        console.warn('[ANRANST Chat] Config load failed, widget disabled');
      });
  }

  function startTimer() {
    setInterval(tick, 1000);
  }

  // Ensure visitor session exists
  function ensureSession() {
    if (sessionToken) {
      // Verify session still valid
      fetch(CHAT_BASE + '/api/session/' + sessionToken)
        .then(function(r) {
          if (!r.ok) {
            sessionToken = null;
            createNewSession();
          } else {
            updatePageContext();
          }
        })
        .catch(function() {
          createNewSession();
        });
    } else {
      createNewSession();
    }
  }

  function createNewSession() {
    fetch(CHAT_BASE + '/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_id: SITE_ID,
        language: language,
        page_url: window.location.pathname,
        page_title: document.title,
        referrer: document.referrer,
      }),
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        sessionToken = data.token;
        saveSession();
      })
      .catch(function() {});
  }

  // Show contact card (5s)
  function showContactCard() {
    if (cardShown || chatShown) return;
    cardShown = true;
    
    var script = document.createElement('script');
    script.src = CHAT_BASE + '/widget/contact-card.js';
    script.onload = function() {
      if (window.ANRANSTContactCard) {
        window.ANRANSTContactCard.init({
          base: CHAT_BASE,
          siteId: SITE_ID,
          language: language,
          i18n: config.settings.i18n,
          whatsappNumber: config.settings.whatsappNumber,
          wechatId: config.settings.wechatId,
          wechatQrPath: config.settings.wechatQrPath,
          brandName: config.settings.brandName,
          onChatClick: function() {
            showChatWindow('card_click');
          },
          onDismiss: function() {
            cardShown = false;
            cardDismissed = true;
            saveSession();
            showMinimizedButton();
          },
        });
      }
    };
    document.head.appendChild(script);
  }

  // Show chat window (30s or click)
  function showChatWindow(trigger) {
    if (chatShown) return;
    chatShown = true;
    cardShown = false; // hide card if open

    // Dismiss card
    if (window.ANRANSTContactCard && window.ANRANSTContactCard.dismiss) {
      window.ANRANSTContactCard.dismiss();
    }

    // Create conversation
    function startChat() {
      fetch(CHAT_BASE + '/api/conversation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: sessionToken,
          trigger_source: trigger,
        }),
      })
        .then(function(r) { return r.json(); })
        .then(function(data) {
          conversationId = data.conversation_id;
          sessionStorage.setItem('anranst_chat_conv', conversationId);
          loadChatWidget();
        })
        .catch(function() {
          // Fallback: still show widget with offline mode
          loadChatWidget();
        });
    }

    function loadChatWidget() {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = CHAT_BASE + '/widget/widget.css';
      document.head.appendChild(link);

      var script = document.createElement('script');
      script.src = CHAT_BASE + '/widget/chat-window.js';
      script.onload = function() {
        if (window.ANRANSTChatWindow) {
          window.ANRANSTChatWindow.init({
            base: CHAT_BASE,
            siteId: SITE_ID,
            language: language,
            i18n: config.settings.i18n,
            whatsappNumber: config.settings.whatsappNumber,
            wechatId: config.settings.wechatId,
            brandName: config.settings.brandName,
            brandColor: config.settings.brandColor,
            sessionToken: sessionToken,
            conversationId: conversationId,
            pageContext: {
              url: window.location.pathname,
              title: document.title,
            },
            onClose: function() {
              chatShown = false;
              showMinimizedButton();
            },
          });
        }
      };
      document.head.appendChild(script);
    }

    if (sessionToken) {
      startChat();
    } else {
      // Create session first
      createNewSession();
      setTimeout(function() {
        if (sessionToken) startChat();
        else loadChatWidget(); // fallback
      }, 1000);
    }
  }

  // Show minimized button
  function showMinimizedButton() {
    if (document.getElementById('anranst-chat-bubble')) return;

    var bubble = document.createElement('div');
    bubble.id = 'anranst-chat-bubble';
    var i18n = (config && config.settings && config.settings.i18n && config.settings.i18n[language]) || {};
    var label = i18n.minimizedLabel || 'Support';
    var brandName = (config && config.settings && config.settings.brandName) || 'ANRANST';
    
    bubble.innerHTML = '<div style="'
      + 'position:fixed;top:50%;right:24px;transform:translateY(-50%);width:150px;height:150px;border-radius:50%;'
      + 'background:' + ((config && config.settings && config.settings.brandColor) || '#2E7DD1') + ';'
      + 'color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;'
      + 'box-shadow:0 8px 32px rgba(0,0,0,0.35);z-index:99998;transition:transform 0.2s;'
      + '" onmouseover="this.style.transform=\'translateY(-50%) scale(1.1)\'" onmouseout="this.style.transform=\'translateY(-50%) scale(1)\'">'
      + '<svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'
      + '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'
      + '</svg></div>';
    
    bubble.title = label;
    bubble.addEventListener('click', function() {
      bubble.remove();
      showChatWindow('manual_click');
    });
    document.body.appendChild(bubble);
  }

  // Initialize
  loadSession();
  loadConfig();

  // Expose for external control
  window.ANRANSTChat = {
    open: function() { showChatWindow('manual_click'); },
    close: function() {
      if (window.ANRANSTChatWindow && window.ANRANSTChatWindow.close) {
        window.ANRANSTChatWindow.close();
      }
    },
  };

})();
