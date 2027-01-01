import { createApp } from 'vue'
import App from './App.vue'
import './styles/tokens.css'
import './styles/base.css'
import './composables/useMotion'
import { vTilt } from './directives/tilt'

createApp(App).directive('tilt', vTilt).mount('#app')
