import { ControlIcon } from "./icons.jsx";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

const desktop = "(min-width: 48rem)";
const rootMenuKey = "console-pages";

function navigationItems({ t, view, scope, home, settingsActive, hasVoice, messageUnreadCount, sessionAction }) {
  const page = name => ({
    key: name, title: t("console-" + name), current: view === name, target: { view: name, scope },
  });
  const messages = page("voice-messaging");
  if (messageUnreadCount > 0) {
    messages.badge = t("voice-unread-badge", { count: messageUnreadCount });
    messages.accessibleTitle = t("voice-messages-with-unread", { count: messageUnreadCount });
  }
  return [
    ...(!home ? [{ key: "home", title: t("console-home"), target: { view: "overview", scope: "site" } }] : []),
    ...(hasVoice ? [messages] : []),
    { key: "settings", title: t("console-settings"), current: settingsActive,
      target: { view: "preferences", scope: "site" } },
    ...(sessionAction ? [sessionAction] : []),
  ];
}

function PageLabel({ item }) {
  return <>
    <ControlIcon name={item.icon ?? item.key} />{item.title}
    {item.badge && <span className="nav-unread-count" aria-hidden="true">{item.badge}</span>}
  </>;
}

export function menuItems(menu) {
  return [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])]
    .filter(item => item.closest('[role="menu"]') === menu);
}

function DisabledCategory({ item, ...props }) {
  return <button type="button" aria-label={item.accessibleTitle ?? item.title} {...props}>
    <ControlIcon name={item.icon ?? item.key} /><span aria-hidden="true">{item.title}</span>
  </button>;
}

function MenuButton({ item, expanded, controls, open, className, buttonRef }) {
  return <button type="button" ref={buttonRef} className={className} data-current={item.current || undefined}
    aria-label={item.accessibleTitle} aria-haspopup="menu"
    aria-expanded={expanded} aria-controls={expanded ? controls : undefined}
    onClick={event => open(item, event.currentTarget, expanded ? "close" : "toggle")}
    onKeyDown={event => {
      if (expanded && (event.key === "Escape" || event.key === "Tab")) {
        if (event.key === "Escape") event.preventDefault();
        open(item, event.currentTarget, "close");
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      open(item, event.currentTarget, event.key === "ArrowDown" ? "first" : "last");
    }}><ControlIcon name={item.icon ?? item.key} />{item.title}</button>;
}

export function PopupMenu({ frame, id, depth, nested, collapse, children, onKeyDown }) {
  const panel = useRef(null);
  useLayoutEffect(() => {
    const menu = panel.current;
    const anchor = frame.anchor;
    const gap = 4;
    const margin = 8;
    const fit = (value, size, limit) => Math.max(margin, Math.min(value, limit - size - margin));
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      const { clientWidth, clientHeight } = document.documentElement;
      const rtl = getComputedStyle(menu).direction === "rtl";
      const start = rect.left - width - gap;
      const end = rect.right + gap;
      let left = rtl ? rect.right - width : rect.left;
      if (nested) {
        left = rtl ? start : end;
        if (left < margin || left + width > clientWidth - margin) left = rtl ? end : start;
      }
      let top = nested ? rect.top : rect.bottom + gap;
      if (!nested && top + height > clientHeight - margin && rect.top - height - gap >= margin) {
        top = rect.top - height - gap;
      }
      menu.style.left = fit(left, width, clientWidth) + "px";
      menu.style.top = fit(top, height, clientHeight) + "px";
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    const geometry = new ResizeObserver(position);
    geometry.observe(menu);
    geometry.observe(anchor);
    return () => {
      geometry.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [frame.anchor, nested]);

  return <ul className="nav-popup" id={id} role="menu" aria-label={frame.item.accessibleTitle ?? frame.item.title}
    data-menu-depth={depth} ref={panel}
    onKeyDown={event => {
      if (event.target.closest('[role="menu"]') === event.currentTarget) onKeyDown(event, depth);
    }}>
    {collapse && <li role="none"><button type="button" role="menuitem" tabIndex={-1} data-menu-key="collapse"
      className="nav-menu-collapse" aria-expanded="true" onClick={collapse}><ControlIcon name="back" />{frame.item.title}</button></li>}
    {frame.item.items.map(children)}
  </ul>;
}

export function SectionNavigation({ t, move, sessionAction, busy, ...props }) {
  const items = navigationItems({ t, sessionAction, ...props });
  return <NavigationMenus {...{ items, move, sessionAction, busy }} title={t("console-menu")} station />;
}

export function PortActionsMenu({ t, name, connect, disconnect, connected, radioBusy, remove, settings, expanded }) {
  const radio = connected ? "disconnect" : "connect";
  const action = (key, activate) => ({
    key, title: t("console-" + key + "-port"),
    accessibleTitle: t("console-" + key + "-named-port", { name }),
    activate,
  });
  const items = [
    { ...action(radio, connected ? disconnect : connect), key: "radio-connection", icon: radio,
      disabled: radioBusy && !connected, keepOpen: true },
  ];
  if (settings) items.push({ key: "settings", title: t("console-port-settings"),
    accessibleTitle: t("console-port-settings-for", { name }), activate: settings });
  if (remove) items.push(action("remove", remove));
  return <NavigationMenus items={items} title={t("console-port-actions")}
    accessibleTitle={t("console-port-actions-for", { name })} inline={expanded} />;
}

function NavigationMenus({ items, move, sessionAction, busy, title, accessibleTitle, inline, station }) {
  const id = useId();
  const nav = useRef(null);
  const pendingFocus = useRef(null);
  const sessionButton = useRef(null);
  const compactButton = useRef(null);
  const inlineAction = useRef(null);
  const restoreInlineFocus = useRef(false);
  const [chain, setChain] = useState([]);
  const [compact, setCompact] = useState(() => !matchMedia(desktop).matches);
  const actionMenu = Boolean(accessibleTitle);
  const Wrapper = actionMenu ? "div" : "nav";
  const rootItem = { key: rootMenuKey, title, accessibleTitle, items, icon: actionMenu ? "more" : "menu" };
  const popupRoot = (compact || actionMenu) && !inline && !station;
  let choices = popupRoot ? [rootItem] : items;
  const menus = [];
  for (const frame of chain) {
    const item = choices.find(choice => choice.key === frame.key);
    if (!item?.items || item.disabled) break;
    menus.push({ item, anchor: frame.anchor });
    choices = item.items;
  }
  const root = menus[0];
  const opened = Boolean(root);
  const menuId = depth => id + "-menu-" + depth;

  useEffect(() => {
    const screen = matchMedia(desktop);
    const resized = () => {
      setChain([]);
      setCompact(!screen.matches);
    };
    screen.addEventListener("change", resized);
    return () => screen.removeEventListener("change", resized);
  }, []);

  useEffect(() => {
    if (!opened) return;
    const outside = event => {
      if (!nav.current?.contains(event.target)) setChain([]);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [opened]);

  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const { depth, key, edge } = pendingFocus.current;
    const menu = nav.current?.querySelector('[data-menu-depth="' + depth + '"]');
    const candidates = menuItems(menu);
    const item = key ? candidates.find(candidate => candidate.dataset.menuKey === key)
      : edge === "last" ? candidates.at(-1) : candidates.find(candidate => candidate.dataset.menuKey !== "collapse");
    item?.focus();
    pendingFocus.current = null;
  }, [chain]);

  useLayoutEffect(() => {
    if (!inline || !chain.length) return;
    if (restoreInlineFocus.current && document.activeElement === document.body) inlineAction.current?.focus();
    restoreInlineFocus.current = false;
    setChain([]);
  }, [chain, inline]);

  const sessionKey = sessionAction?.key;
  useEffect(() => {
    if (sessionKey !== "sign-in" || document.activeElement !== document.body) return;
    if (popupRoot) {
      pendingFocus.current = { depth: 0, key: sessionKey };
      setChain([{ key: rootMenuKey, anchor: compactButton.current }]);
    } else sessionButton.current?.focus();
  }, [popupRoot, sessionKey]);

  function close(restore = false) {
    restoreInlineFocus.current = false;
    if (restore) root?.anchor.focus();
    setChain([]);
  }

  function open(item, anchor, edge, depth = 0) {
    if (item.disabled) return;
    if (edge === "close") {
      close(true);
      return;
    }
    if (edge === "toggle" && !compact && (!actionMenu || inline || depth > 0)) {
      pendingFocus.current = null;
      anchor.focus();
    } else {
      // Compact submenus replace their triggers with an expanded collapse item.
      const key = edge === "toggle" && depth > 0 ? "collapse" : undefined;
      pendingFocus.current = { depth, key, edge };
    }
    setChain(previous => [...previous.slice(0, depth), { key: item.key, anchor }]);
  }

  function collapse(depth) {
    if (depth === 0) {
      close(true);
      return;
    }
    pendingFocus.current = { depth: depth - 1, key: menus[depth].item.key };
    setChain(previous => previous.slice(0, depth));
  }

  function activate(item, control) {
    if (item.keepOpen && popupRoot) restoreInlineFocus.current = control === document.activeElement;
    else if (!item.keepOpen) close(actionMenu);
    if (item.activate) item.activate();
    else move(item.target, item.current);
  }

  function menuKey(event, depth) {
    const menu = event.currentTarget;
    const candidates = menuItems(menu);
    // Compact submenus already include a collapse button in their item list.
    const opener = compact && depth > 0 ? null : menus[depth].anchor;
    const item = event.target;
    const index = candidates.indexOf(item);
    const openedChild = menus[depth + 1]?.anchor === item;
    const rtl = getComputedStyle(menu).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    let destination;
    switch (event.key) {
      case "ArrowDown": destination = candidates[index + 1] ?? opener ?? candidates[0]; break;
      case "ArrowUp": destination = candidates[index - 1] ?? opener ?? candidates.at(-1); break;
      case "Home": destination = candidates[0]; break;
      case "End": destination = candidates.at(-1); break;
      case "Escape": collapse(openedChild ? depth + 1 : depth); break;
      case forward:
        if (item.getAttribute("aria-haspopup") === "menu") {
          if (openedChild) {
            menuItems(nav.current?.ownerDocument.getElementById(menuId(depth + 1)))[0]?.focus();
          } else {
            const child = menus[depth].item.items.find(candidate => candidate.key === item.dataset.menuKey);
            if (child) open(child, item, "first", depth + 1);
          }
        }
        break;
      case backward:
        if (openedChild || depth > 0) collapse(openedChild ? depth + 1 : depth);
        break;
      case "Tab":
        close(true);
        return;
      default: return;
    }
    event.preventDefault();
    if (destination) {
      if (menus.length > depth + 1) setChain(previous => previous.slice(0, depth + 1));
      destination.focus();
    }
  }

  function popup(depth) {
    const openFrame = menus[depth];
    const child = menus[depth + 1]?.item.key;
    return <PopupMenu frame={compact ? { item: openFrame.item, anchor: root.anchor } : openFrame} id={menuId(depth)}
      depth={depth} nested={!compact && depth > 0} onKeyDown={menuKey}
      collapse={compact && depth > 0 ? () => collapse(depth) : undefined}>
      {item => <li role="none" key={item.key}>
        {item.disabled ? <DisabledCategory item={item} role="menuitem" tabIndex={-1} aria-disabled="true"
          data-menu-key={item.key} /> : item.items ? <>
          <button type="button" role="menuitem" tabIndex={-1} data-menu-key={item.key}
            aria-label={item.accessibleTitle} aria-haspopup="menu" aria-expanded={child === item.key}
            aria-controls={child === item.key ? menuId(depth + 1) : undefined}
            data-current={item.current || undefined}
            onClick={event => {
              if (child === item.key) collapse(depth + 1);
              else open(item, event.currentTarget, "toggle", depth + 1);
            }}><ControlIcon name={item.icon ?? item.key} />{item.title}</button>
          {child === item.key && !compact && popup(depth + 1)}
        </> : <button type="button" role="menuitem" tabIndex={-1} data-menu-key={item.key}
          aria-label={item.accessibleTitle} aria-current={item.current ? "page" : undefined} onClick={event => activate(item, event.currentTarget)}><PageLabel item={item} /></button>}
      </li>}
    </PopupMenu>;
  }

  return <Wrapper ref={nav} className={actionMenu ? "site-port-menu" : "station-actions section-nav"}
    aria-label={inline ? accessibleTitle : actionMenu ? undefined : title} aria-busy={busy}
    role={inline ? "group" : undefined} data-inline={inline || undefined} onKeyDown={event => {
      if (actionMenu && event.key === "Enter" && event.repeat) event.preventDefault();
    }} onBlur={event => {
      if (root && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
    }}>
    {popupRoot ? <MenuButton buttonRef={compactButton} item={rootItem}
      controls={menuId(compact ? menus.length - 1 : 0)} expanded={root?.item.key === rootMenuKey}
      className="nav-menu-button" open={open} /> : <div className="page-list">
      {items.map(item => {
        if (item.disabled) return <DisabledCategory key={item.key} item={item} className="nav-page-button" disabled />;
        if (item.items) return <MenuButton key={item.key} item={item} expanded={root?.item.key === item.key}
          controls={menuId(0)} className="nav-menu-button" open={open} />;
        return <button key={item.key} type="button" className="nav-page-button" ref={item === sessionAction ? sessionButton : item.keepOpen ? inlineAction : undefined}
          aria-label={item.accessibleTitle} aria-current={item.current ? "page" : undefined}
          onClick={event => activate(item, event.currentTarget)}><PageLabel item={item} /></button>;
      })}
    </div>}
    {root && popup(compact ? menus.length - 1 : 0)}
  </Wrapper>;
}
