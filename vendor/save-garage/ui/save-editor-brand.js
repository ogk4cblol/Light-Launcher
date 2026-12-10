/* Save Editor — Light Launcher integrated branding pass (preserves upstream LICENSE/NOTICE/CREDITS) */
(function () {
  function rebrandTextNode(node) {
    if (!node || !node.nodeValue) return;
    if (/Save\s+Garage/i.test(node.nodeValue)) {
      node.nodeValue = node.nodeValue.replace(/Save\s+Garage/gi, 'Save Editor');
    }
  }

  function sweep(root) {
    if (!root) return;
    if (document.title && /Save\s+Garage/i.test(document.title)) {
      document.title = document.title.replace(/Save\s+Garage/gi, 'Save Editor');
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (parent && (parent.tagName === 'SCRIPT' || parent.tagName === 'STYLE')) continue;
      rebrandTextNode(n);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    sweep(document.body);
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData') {
          rebrandTextNode(m.target);
        } else {
          for (const added of m.addedNodes) {
            if (added.nodeType === Node.TEXT_NODE) rebrandTextNode(added);
            else if (added.nodeType === Node.ELEMENT_NODE) sweep(added);
          }
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
})();
