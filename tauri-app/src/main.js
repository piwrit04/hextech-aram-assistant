import { createApp } from 'vue'
import App from './App.vue'
import './styles/tokens.css'
import './styles/base.css'
import './composables/useMotion'
import { vTip } from './directives/tooltip'

createApp(App).directive('tip', vTip).mount('#app')
