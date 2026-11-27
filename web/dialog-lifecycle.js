// Shared keyboard/focus ownership; callers retain responsibility for rendering.
const focusSelector = 'button, a[href], input, select, textarea, [tabindex]';
export function captureDialogReturnFocus(doc = document) {
  const original = doc.activeElement;
  const index = [...doc.querySelectorAll(focusSelector)].indexOf(original);
  const id = original?.id;
  return () => {
    const target = original?.isConnected ? original
      : (id && doc.getElementById(id)) || doc.querySelectorAll(focusSelector)[index];
    target?.focus();
  };
}

export function activateDialog(root, { onClose, initialFocus, restoreFocus = captureDialogReturnFocus(root.ownerDocument) }) {
  const doc = root.ownerDocument;
  let active = true;
  const items = () => [...root.querySelectorAll(focusSelector)].filter(el =>
    !el.disabled && el.tabIndex >= 0 && !el.hidden && !el.closest('[hidden], [inert]')
    && el.getClientRects().length);
  const focusFirst = () => (initialFocus?.isConnected ? initialFocus : items()[0] || root).focus();
  root.setAttribute('tabindex', '-1');
  function keydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    } else if (event.key === 'Tab') {
      const all = items();
      const index = all.indexOf(doc.activeElement);
      if (!all.length || index < 0 || (event.shiftKey ? index === 0 : index === all.length - 1)) {
        event.preventDefault();
        ((event.shiftKey ? all.at(-1) : all[0]) || root).focus();
      }
    }
  }
  function focusin(event) {
    if (!root.contains(event.target)) focusFirst();
  }
  doc.addEventListener('keydown', keydown, true);
  doc.addEventListener('focusin', focusin);
  focusFirst();
  return ({ restore = true } = {}) => {
    if (!active) return;
    active = false;
    doc.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('focusin', focusin);
    if (restore) restoreFocus();
  };
}
