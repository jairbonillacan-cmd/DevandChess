import { render } from 'solid-js/web';
import { App, dismissBootLoader } from './App';
import './styles/index.css';

export { dismissBootLoader };

const root = document.getElementById('root');
if (root) {
  try {
    render(() => <App />, root);
  } catch (err) {
    dismissBootLoader();
    throw err;
  }
} else {
  dismissBootLoader();
}
