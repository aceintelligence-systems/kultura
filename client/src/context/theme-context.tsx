"use client";

import React, { createContext, useContext, useEffect } from "react";
import { THEME_LIGHT } from "@/lib/constants";

type Theme = "light";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: THEME_LIGHT,
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.classList.remove("dark");
      root.classList.add("light");
      root.setAttribute("data-theme", THEME_LIGHT);
    }
    try {
      localStorage.setItem("kultura_theme", THEME_LIGHT);
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme: THEME_LIGHT,
        toggleTheme: () => {},
        setTheme: () => {},
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
