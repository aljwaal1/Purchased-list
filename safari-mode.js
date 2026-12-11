(()=>{
  // Keep this legacy URL for earlier shells. Install help is now in Settings.
  const standalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
  document.documentElement.classList.toggle('safari-shortcut-mode',!standalone);
})();
