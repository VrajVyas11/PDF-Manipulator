import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "!./node_modules/**/*", // Explicitly exclude node_modules
  ],
  theme: {
    extend: {
      colors: {
        ring: "hsl(var(--ring))",
        purple: {
          200: "#BCB6FF",
        },
        dark: {
          400: "#7986AC",
        },
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        p1: "#2EF2FF",
        p3: "#C8EA80",
        p4: "#F1F2F7",
        p5: "#C6C9D6",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
      },
      boxShadow: {
        200: "0px 4px 4px rgba(0, 0, 0, 0.25), 0px 16px 24px rgba(0, 0, 0, 0.25), inset 0px 4px 10px #3391FF",
      },
      fontFamily: {
        brand: ["var(--font-brand)", "var(--font-sora)", "sans-serif"],
        display: ["var(--font-sora)", "system-ui", "sans-serif"],
        text: ["var(--font-sora)", "system-ui", "sans-serif"],
        poppins: ["var(--font-sora)", "sans-serif"],
      },
      spacing: {
        "2/5": "40%",
        "3/5": "60%",
        "7/20": "35%",
      },
      zIndex: {
        1: "1",
        2: "2",
        4: "4",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  plugins: [require("tailwindcss-animate")],
};

export default config;
