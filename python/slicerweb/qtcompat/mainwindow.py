"""The main window of the application, for the modules that work with it.

A module that makes an application of its own out of Slicer does it through the main window: it
hides the toolbars, the menu bar and the module panel (slicer.util.setToolbarsVisible, ...), and
lays widgets of its own over the views - children of the main window's central widget, or of a view
- which it keeps in a corner by following the resize events of their parent (SlicerHeart's
SimplifiedViewer does all of these).

The page has no Qt main window, but it has what a module reaches through one:

- ``qSlicerMainWindow`` is what ``slicer.util.mainWindow()`` returns: its children are stand-ins
  for the toolbar, the menu bar, the logo, the module panel and its dock widget, the data probe and
  the status bar, by the names desktop Slicer gives them. Showing and hiding them shows and hides
  the parts of the page that take their place, which the page is told in a ``main-window`` event
  (web/src/app/App.vue).
- ``OverlayHost`` is a part of the page that widgets are laid over: the main window's central
  widget lies over the views, and each view has one of its own. A child of one is placed where it
  asks to be (QWidget.move) at the size it asks for (setFixedSize), above what the page draws
  there; the host sends a resize event to its event filters when the page resizes it.
"""

import logging

from . import dom
from .core import QObject
from .types import QEvent, QSize
from .widgets import QDockWidget, QLabel, QMainWindow, QMenuBar, QStatusBar, QToolBar, QWidget

logger = logging.getLogger("slicerweb.qt")


class OverlayHost(QWidget):
    """A layer over a part of the page, in which widgets are placed by their own geometry."""

    _classes = "sw-overlay-host"
    _laysChildrenOverPage = True

    def __init__(self, selector=None, parent=None):
        super().__init__(parent)
        self._selector = selector
        self._resizeObserver = None
        self._resizeProxy = None
        self._resizePending = False
        if selector:
            self.attach()

    # ------------------------------------------------------------------ in the page
    def setSelector(self, selector):
        self._selector = selector
        self.attach()

    def attach(self):
        """Put the layer in its place in the page. Done again when the page has made that place
        anew (a view of a layout that is shown again): the widgets in the layer go with it."""
        container = dom.query(self._selector) if self._selector else None
        if container is None:
            return False
        try:
            if self._el.parentNode is None or not container.isSameNode(self._el.parentNode):
                container.appendChild(self._el)
        except AttributeError:   # no page (a test without a browser)
            container.appendChild(self._el)
        self._observeSize()
        self._scheduleResizeEvent()
        return True

    def isAttached(self):
        try:
            return bool(self._el.isConnected)
        except AttributeError:
            return getattr(self._el, "parentNode", None) is not None

    def _observeSize(self):
        if self._resizeObserver is not None or dom.js is None or not hasattr(dom.js, "ResizeObserver"):
            return
        self._resizeProxy = dom.proxy(lambda *args: self._scheduleResizeEvent())
        self._resizeObserver = dom.js.ResizeObserver.new(self._resizeProxy)
        self._resizeObserver.observe(self._el)

    # ------------------------------------------------------------------ the widgets in it
    def _childAdded(self, child):
        if not isinstance(child, QWidget):
            return
        try:
            self._el.appendChild(child._el)
            child._el.style.position = "absolute"
            child._el.style.pointerEvents = "auto"
        except Exception:
            logger.debug("A widget could not be laid over the page", exc_info=True)
        self._scheduleResizeEvent()

    def _scheduleResizeEvent(self):
        """Tell the event filters that the layer has a (new) size - once, after what is running now:
        a widget that keeps itself in a corner places itself when it is told, and it is told again
        after it was given its size."""
        if self._resizePending:
            return
        self._resizePending = True
        dom.set_timeout(self._sendResizeEvent, 0)

    def _sendResizeEvent(self):
        self._resizePending = False
        self._sendEvent(QEvent(QEvent.Resize))

    def _destroy(self):
        if self._resizeObserver is not None:
            try:
                self._resizeObserver.disconnect()
                self._resizeProxy.destroy()
            except Exception:
                pass
            self._resizeObserver = None
        super()._destroy()


# ---------------------------------------------------------------------------- parts of the window
class _Part:
    """Mixin of the stand-ins of the main window's parts: what is shown of them is the page's, so
    a change of their visibility is told to the page."""

    def setVisible(self, visible):
        self._visible = bool(visible)
        window = self.window()
        if isinstance(window, qSlicerMainWindow):
            window._publish()

    def isVisible(self):
        return self._visible

    visible = property(lambda self: self._visible, lambda self, value: self.setVisible(value))


class _ToolBar(_Part, QToolBar):
    pass


class _MenuBar(_Part, QMenuBar):
    pass


class _LogoLabel(_Part, QLabel):
    def setPixmap(self, pixmap):
        """The page keeps its own logo."""


class _StatusBar(_Part, QStatusBar):
    pass


class _DataProbe(_Part, QWidget):
    """The Data Probe section of the module panel: the page has none."""


class qSlicerModulePanel(_Part, QWidget):
    """The module panel (ModulePanel): the help of the module shown in it can be hidden."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self._helpAndAcknowledgmentVisible = True

    def _getHelpVisible(self):
        return self._helpAndAcknowledgmentVisible

    def _setHelpVisible(self, visible):
        self._helpAndAcknowledgmentVisible = bool(visible)
        self.window()._publish()

    helpAndAcknowledgmentVisible = property(_getHelpVisible, _setHelpVisible)

    def setHelpAndAcknowledgmentVisible(self, visible):
        self._setHelpVisible(visible)


class _PanelDockWidget(_Part, QDockWidget):
    """The dock widget of the module panel (PanelDockWidget): shown or not, with or without its
    title bar (slicer.util.setModulePanelTitleVisible replaces the title bar with an empty widget)."""

    def setTitleBarWidget(self, widget):
        super().setTitleBarWidget(widget)
        self.window()._publish()


class qSlicerMainWindow(QMainWindow):
    """What slicer.util.mainWindow() returns in the page."""

    def __init__(self):
        super().__init__()
        self.setObjectName("qSlicerMainWindow")
        self._publishing = False   # until all its parts are made
        self._central = OverlayHost("[data-name='mainWindowCentralWidget']", self)
        self._central.setObjectName("CentralWidget")
        self._toolBar = _ToolBar(self)
        self._toolBar.setObjectName("MainToolBar")
        self._menuBar = _MenuBar(self)
        self._menuBar.setObjectName("menubar")
        self._logo = _LogoLabel("", self)
        self._logo.setObjectName("LogoLabel")
        self._modulePanel = qSlicerModulePanel(self)
        self._modulePanel.setObjectName("ModulePanel")
        self._dock = _PanelDockWidget(self)
        self._dock.setObjectName("PanelDockWidget")
        self._dataProbe = _DataProbe(self)
        self._dataProbe.setObjectName("DataProbeCollapsibleWidget")
        self._statusBar = _StatusBar(self)
        self._statusBar.setObjectName("StatusBar")
        self._resizeProxy = None
        if dom.js is not None and hasattr(dom.js, "addEventListener"):
            self._resizeProxy = dom.proxy(lambda *args: self._sendEvent(QEvent(QEvent.Resize)))
            dom.js.addEventListener("resize", self._resizeProxy)
        self._publishing = True

    def window(self):
        return self

    # ------------------------------------------------------------------ QMainWindow
    def centralWidget(self):
        return self._central

    def statusBar(self):
        return self._statusBar

    def menuBar(self):
        return self._menuBar

    def addDockWidget(self, area, dockWidget):
        """The module panel is where the page has it, whichever side a module asks for."""
        self._dockArea = area

    def dockWidgetArea(self, dockWidget):
        return getattr(self, "_dockArea", 1)

    def _pageSize(self):
        try:
            return int(dom.js.innerWidth), int(dom.js.innerHeight)
        except Exception:
            return 0, 0

    @property
    def size(self):
        """The size of the page (a Qt property: mainWindow.size.width(); also called)."""
        return QSize(*self._pageSize())

    @property
    def rect(self):
        from .types import QRect

        return QRect(0, 0, *self._pageSize())

    def isVisible(self):
        return True

    def close(self):
        """A page is closed by its user."""
        return False

    # ------------------------------------------------------------------ what the page shows of it
    def state(self):
        return {
            "toolBarsVisible": self._toolBar.isVisible(),
            "menuBarVisible": self._menuBar.isVisible(),
            "logoVisible": self._logo.isVisible(),
            "modulePanelVisible": self._dock.isVisible(),
            "modulePanelTitleVisible": self._dock.titleBarWidget() is None,
            "moduleHelpVisible": self._modulePanel.helpAndAcknowledgmentVisible,
        }

    def _publish(self):
        if not getattr(self, "_publishing", False):
            return
        from .. import host

        state = self.state()
        if state != getattr(self, "_published", None):
            self._published = state
            host.emit("main-window", state)


_mainWindow = None


def mainWindow():
    """The main window of the application (made when it is first asked for)."""
    global _mainWindow
    if _mainWindow is None:
        _mainWindow = qSlicerMainWindow()
    return _mainWindow
