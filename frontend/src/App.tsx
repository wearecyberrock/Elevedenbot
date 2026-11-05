import React from 'react';
import { TopNav } from './components/layout/TopNav';
import { MainWorkspace } from './components/layout/MainWorkspace';
import './styles/terminal-canvas.css';

export const App: React.FC = () => {
  return (
    <div className="app-viewport">
      <TopNav />
      <MainWorkspace />
    </div>
  );
};

export default App;
