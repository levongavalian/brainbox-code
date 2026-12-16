; Brainbox Code: installer copy in the product's voice.
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Install Brainbox Code"
  !define MUI_WELCOMEPAGE_TEXT "A fast, quiet editor for code and text.$\r$\n$\r$\nThis sets up Brainbox Code on your computer. It takes about a minute, and you can choose where it goes on the next screens.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend
