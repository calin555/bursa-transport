import { motion, useReducedMotion } from 'motion/react';

// apariție la derulare (o singură dată); respectă „reduce motion”
export function Reveal({ delay = 0, y = 14, className, children, as = 'div' }) {
  const reduce = useReducedMotion();
  const M = motion[as] || motion.div;
  if (reduce) return <M className={className}>{children}</M>;
  return (
    <M className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.55, delay, ease: [0.2, 0.7, 0.2, 1] }}>
      {children}
    </M>
  );
}
