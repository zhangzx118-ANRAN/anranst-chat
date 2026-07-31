/**
 * ANRANST Chat Window (30s trigger)
 * Phase 3: Full chat interface (~12KB)
 */
(function() {
  'use strict';

  var state = null;
  var container = null;
  var messagesContainer = null;
  var messageInput = null;
  var typingIndicator = null;
  var ws = null;
  var isOpen = false;
  var attachmentData = null;

  function init(options) {
    state = options;
    render();
    loadHistory();
    connectWebSocket();
  }

  function getI18n() {
    return (state.i18n && state.i18n[state.language]) || {};
  }

  function t(key) {
    var i18n = getI18n();
    return i18n[key] || key;
  }

  function render() {
    // Remove existing
    close();

    container = document.createElement('div');
    container.id = 'anranst-chat-window';
    container.style.cssText = [
      'position:fixed',
      'top:50%',
      'right:24px',
      'transform:translateY(-50%)',
      'width:600px',
      'max-width:calc(100vw - 48px)',
      'height:800px',
      'max-height:calc(100vh - 48px)',
      'background:#fff',
      'border-radius:20px',
      'box-shadow:0 12px 40px rgba(0,0,0,0.25)',
      'z-index:100000',
      'display:flex',
      'flex-direction:column',
      'font-family:Segoe UI,Microsoft YaHei,PingFang SC,Helvetica Neue,Arial,sans-serif',
      'overflow:hidden',
      'animation:anranst-chat-slide-in 0.3s ease-out',
    ].join(';');

    // Add animation
    if (!document.getElementById('anranst-chat-anim')) {
      var style = document.createElement('style');
      style.id = 'anranst-chat-anim';
      style.textContent = '@keyframes anranst-chat-slide-in{from{transform:translateY(20px);opacity:0}to{transform:translateY(0);opacity:1}}';
      document.head.appendChild(style);
    }

    var brandColor = state.brandColor || '#2E7DD1';
    var headerText = state.brandName || 'ANRANST';

    container.innerHTML = [
      // Header
      '<div style="background:' + brandColor + ';color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0">',
      '  <div style="display:flex;align-items:center;gap:10px">',
      '    <div style="width:36px;height:36px;background:rgba(255,255,255,0.2);border-radius:50%;display:flex;align-items:center;justify-content:center">',
      '      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
      '    </div>',
      '    <div>',
      '      <div style="font-size:15px;font-weight:600">' + headerText + '</div>',
      '      <div id="anranst-chat-status" style="font-size:12px;opacity:0.85">' + t('statusOnline') + '</div>',
      '    </div>',
      '  </div>',
      '  <button id="anranst-chat-close" style="background:none;border:none;color:#fff;cursor:pointer;padding:4px;font-size:20px;line-height:1">×</button>',
      '</div>',
      // Messages area
      '<div id="anranst-chat-messages" style="flex:1;overflow-y:auto;padding:16px;background:#f5f7fa;display:flex;flex-direction:column;gap:12px">',
      '  <div style="text-align:center;color:#999;font-size:12px;padding:8px">' + t('welcomeMessage') + '</div>',
      '</div>',
      // Typing indicator
      '<div id="anranst-chat-typing" style="display:none;padding:4px 16px;background:#f5f7fa">',
      '  <div style="display:inline-flex;gap:4px;background:#fff;padding:8px 12px;border-radius:12px;border-bottom-left-radius:4px">',
      '    <span style="width:8px;height:8px;background:#ccc;border-radius:50%;animation:anranst-bounce 1.4s infinite ease-in-out"></span>',
      '    <span style="width:8px;height:8px;background:#ccc;border-radius:50%;animation:anranst-bounce 1.4s infinite ease-in-out 0.2s"></span>',
      '    <span style="width:8px;height:8px;background:#ccc;border-radius:50%;animation:anranst-bounce 1.4s infinite ease-in-out 0.4s"></span>',
      '  </div>',
      '</div>',
      // Attachment preview
      '<div id="anranst-attachment-preview" style="display:none;padding:8px 16px;background:#f5f7fa;border-top:1px solid #eee">',
      '  <div style="display:flex;align-items:center;gap:8px;background:#fff;padding:8px 12px;border-radius:8px">',
      '    <span id="anranst-attachment-name" style="flex:1;font-size:13px;color:#333;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>',
      '    <button id="anranst-attachment-remove" style="background:none;border:none;color:#999;cursor:pointer;font-size:16px">×</button>',
      '  </div>',
      '</div>',
      // Input area
      '<div style="padding:12px 16px;border-top:1px solid #eee;background:#fff;flex-shrink:0">',
      '  <div style="display:flex;align-items:flex-end;gap:8px">',
      '    <button id="anranst-attach-btn" title="' + t('attachFile') + '" style="background:none;border:none;color:#666;cursor:pointer;padding:8px;flex-shrink:0">',
      '      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
      '    </button>',
      '    <textarea id="anranst-chat-input" placeholder="' + t('inputPlaceholder') + '" rows="1" style="',
      '      flex:1;border:1px solid #ddd;border-radius:10px;padding:10px 12px;font-size:14px;resize:none;outline:none;max-height:100px;font-family:inherit',
      '    "></textarea>',
      '    <button id="anranst-send-btn" title="' + t('send') + '" style="',
      '      background:' + brandColor + ';border:none;color:#fff;width:38px;height:38px;border-radius:50%;cursor:pointer;flex-shrink:0;',
      '      display:flex;align-items:center;justify-content:center',
      '    ">',
      '      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
      '    </button>',
      '  </div>',
      '  <div style="display:flex;justify-content:space-between;margin-top:8px;align-items:center">',
      '    <div style="display:flex;gap:12px">',
      '      <a href="https://wa.me/' + state.whatsappNumber + '" target="_blank" style="color:#25D366;font-size:12px;text-decoration:none;display:flex;align-items:center;gap:4px">',
      '        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413"/></svg>',
      '        WhatsApp',
      '      </a>',
      '    </div>',
      '    <div id="anranst-offline-mode" style="display:none;color:#f39c12;font-size:12px">' + t('offlineMode') + '</div>',
      '  </div>',
      '</div>',
    ].join('');

    document.body.appendChild(container);
    isOpen = true;

    // Add bounce animation for typing
    if (!document.getElementById('anranst-bounce-anim')) {
      var bstyle = document.createElement('style');
      bstyle.id = 'anranst-bounce-anim';
      bstyle.textContent = '@keyframes anranst-bounce{0%,80%,100%{transform:scale(0)}40%{transform:scale(1)}}';
      document.head.appendChild(bstyle);
    }

    messagesContainer = document.getElementById('anranst-chat-messages');
    messageInput = document.getElementById('anranst-chat-input');
    typingIndicator = document.getElementById('anranst-chat-typing');

    // Event handlers
    document.getElementById('anranst-chat-close').addEventListener('click', function() {
      close();
      if (state.onClose) state.onClose();
    });

    document.getElementById('anranst-send-btn').addEventListener('click', sendMessage);
    
    messageInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Auto-resize textarea
    messageInput.addEventListener('input', function() {
      this.style.height = 'auto';
      this.style.height = Math.min(this.scrollHeight, 100) + 'px';
    });

    // Attachment
    document.getElementById('anranst-attach-btn').addEventListener('click', function() {
      var input = document.createElement('input');
      input.type = 'file';
      input.onchange = function() {
        if (this.files && this.files[0]) {
          attachmentData = this.files[0];
          document.getElementById('anranst-attachment-name').textContent = attachmentData.name;
          document.getElementById('anranst-attachment-preview').style.display = 'block';
        }
      };
      input.click();
    });

    document.getElementById('anranst-attachment-remove').addEventListener('click', function() {
      attachmentData = null;
      document.getElementById('anranst-attachment-preview').style.display = 'none';
    });

    // Focus input
    messageInput.focus();
  }

  function loadHistory() {
    if (!state.conversationId) return;
    fetch(state.base + '/api/messages/' + state.conversationId)
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.messages) {
          data.messages.forEach(function(msg) {
            addMessage(msg.content, msg.sender || msg.sender_type, msg.created_at, msg.attachment_url);
          });
        }
      })
      .catch(function() {});
  }

  function connectWebSocket() {
    if (!state.sessionToken) return;
    
    var wsUrl = state.base.replace('http', 'ws') + '/ws?token=' + state.sessionToken + '&role=visitor';
    
    try {
      ws = new WebSocket(wsUrl);
    } catch(e) {
      console.warn('[ANRANST Chat] WebSocket not available');
      return;
    }

    ws.onopen = function() {
      updateStatus(t('statusOnline'), true);
    };

    ws.onmessage = function(event) {
      try {
        var data = JSON.parse(event.data);
        handleWsMessage(data);
      } catch(e) {}
    };

    ws.onclose = function() {
      updateStatus(t('statusOffline'), false);
      // Reconnect after 5s
      setTimeout(function() {
        if (isOpen) connectWebSocket();
      }, 5000);
    };

    ws.onerror = function() {
      updateStatus(t('statusOffline'), false);
    };
  }

  function handleWsMessage(data) {
    switch(data.type) {
      case 'message':
        if (data.message && (data.message.sender === 'agent' || data.message.sender_type === 'agent')) {
          addMessage(data.message.content, 'agent', data.message.created_at, data.message.attachment_url);
          hideTyping();
        }
        break;
      case 'typing':
        showTyping();
        break;
      case 'stop_typing':
        hideTyping();
        break;
      case 'agent_status':
        if (data.status === 'online') {
          updateStatus(t('statusOnline'), true);
          document.getElementById('anranst-offline-mode').style.display = 'none';
        } else {
          updateStatus(t('statusOffline'), false);
          document.getElementById('anranst-offline-mode').style.display = 'block';
        }
        break;
    }
  }

  function sendMessage() {
    var text = messageInput.value.trim();
    if (!text && !attachmentData) return;

    // Show message immediately
    addMessage(text, 'visitor', new Date().toISOString());

    // Clear input
    messageInput.value = '';
    messageInput.style.height = 'auto';
    
    // Handle attachment
    if (attachmentData) {
      sendWithAttachment(text, attachmentData);
    } else {
      sendTextMessage(text);
    }
  }

  function sendTextMessage(content) {
    var body = {
      token: state.sessionToken,
      content: content,
    };
    if (state.conversationId) body.conversation_id = state.conversationId;

    fetch(state.base + '/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.conversation_id && !state.conversationId) {
          state.conversationId = data.conversation_id;
        }
      })
      .catch(function() {
        addSystemMessage(t('sendFailed'));
      });
  }

  function sendWithAttachment(content, file) {
    var formData = new FormData();
    formData.append('token', state.sessionToken);
    if (state.conversationId) formData.append('conversation_id', state.conversationId);
    formData.append('content', content || '');
    formData.append('attachment', file);

    fetch(state.base + '/api/messages', {
      method: 'POST',
      body: formData,
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.conversation_id && !state.conversationId) {
          state.conversationId = data.conversation_id;
        }
        attachmentData = null;
        document.getElementById('anranst-attachment-preview').style.display = 'none';
      })
      .catch(function() {
        addSystemMessage(t('sendFailed'));
      });
  }

  function addMessage(content, senderType, timestamp, attachmentUrl) {
    var msg = document.createElement('div');
    var isVisitor = senderType === 'visitor' || sender === 'visitor';
    
    msg.style.cssText = 'display:flex;flex-direction:column;' + (isVisitor ? 'align-items:flex-end' : 'align-items:flex-start');
    
    var bubble = document.createElement('div');
    bubble.style.cssText = [
      'max-width:80%',
      'padding:10px 14px',
      'border-radius:14px',
      'font-size:14px',
      'line-height:1.5',
      'word-break:break-word',
      isVisitor 
        ? 'background:' + (state.brandColor || '#2E7DD1') + ';color:#fff;border-bottom-right-radius:4px'
        : 'background:#fff;color:#333;border-bottom-left-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,0.08)',
    ].join(';');
    
    if (content) {
      bubble.textContent = content;
    }
    
    if (attachmentUrl) {
      var link = document.createElement('a');
      link.href = state.base + attachmentUrl;
      link.target = '_blank';
      link.textContent = attachmentUrl.split('/').pop();
      link.style.cssText = 'display:inline-block;margin-top:6px;color:inherit;text-decoration:underline;font-size:13px';
      bubble.appendChild(link);
    }
    
    msg.appendChild(bubble);
    
    // Timestamp
    var time = document.createElement('div');
    time.style.cssText = 'font-size:11px;color:#999;margin-top:4px;padding:0 4px';
    time.textContent = formatTime(timestamp);
    msg.appendChild(time);
    
    messagesContainer.appendChild(msg);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function addSystemMessage(text) {
    var msg = document.createElement('div');
    msg.style.cssText = 'text-align:center;color:#999;font-size:12px;padding:8px';
    msg.textContent = text;
    messagesContainer.appendChild(msg);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  function showTyping() {
    if (typingIndicator) typingIndicator.style.display = 'block';
  }

  function hideTyping() {
    if (typingIndicator) typingIndicator.style.display = 'none';
  }

  function updateStatus(text, online) {
    var el = document.getElementById('anranst-chat-status');
    if (el) {
      el.textContent = text;
      el.style.color = online ? 'rgba(255,255,255,0.85)' : '#f39c12';
    }
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      return d.getHours().toString().padStart(2,'0') + ':' + d.getMinutes().toString().padStart(2,'0');
    } catch(e) {
      return '';
    }
  }

  function close() {
    if (ws) {
      try { ws.close(); } catch(e) {}
      ws = null;
    }
    var el = document.getElementById('anranst-chat-window');
    if (el) el.remove();
    isOpen = false;
  }

  window.ANRANSTChatWindow = {
    init: init,
    close: close,
  };

})();
