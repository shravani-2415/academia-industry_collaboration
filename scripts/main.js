/* ==========================================================================
   Landing Page Interactions
   - Accessible mobile navigation menu (keyboard, Escape, focus return)
   - Role feature details modal (accessible dialog with Escape & focus return)
   ========================================================================== */

(() => {
  const menuToggle = document.getElementById("mobile-menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");

  if (menuToggle && mobileNav) {
    const openIcon = menuToggle.querySelector(".menu-toggle__open-icon");
    const closeIcon = menuToggle.querySelector(".menu-toggle__close-icon");
    const mobileLinks = mobileNav.querySelectorAll("a");

    function setMenuOpen(isOpen, returnFocus = false) {
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute(
        "aria-label",
        isOpen ? "Close navigation menu" : "Open navigation menu"
      );
      mobileNav.hidden = !isOpen;
      if (openIcon && closeIcon) {
        openIcon.hidden = isOpen;
        closeIcon.hidden = !isOpen;
      }
      if (!isOpen && returnFocus) {
        menuToggle.focus();
      }
    }

    menuToggle.addEventListener("click", () => {
      const currentlyOpen = menuToggle.getAttribute("aria-expanded") === "true";
      setMenuOpen(!currentlyOpen);
      if (!currentlyOpen && mobileLinks.length > 0) {
        mobileLinks[0].focus();
      }
    });

    mobileLinks.forEach((link) => {
      link.addEventListener("click", () => {
        setMenuOpen(false);
      });
    });

    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        menuToggle.getAttribute("aria-expanded") === "true"
      ) {
        setMenuOpen(false, true);
      }
    });
  }

  /* Role Features Modal */
  const ROLE_DETAILS = {
    student: {
      title: "For Students",
      summary:
        "Build a verified academic and skill portfolio, discover institution-approved opportunities, and follow your progress.",
      items: [
        "Register with your name, email, phone number, approved institution, department, course or program, study year, and roll or enrollment number.",
        "Your institution reviews and verifies your student affiliation before granting student-level access.",
        "Add skills by uploading an accompanying certificate—no extra test, quiz, or interview is required to list a skill.",
        "Track each certificate's status (Verification Pending, Verified, or Action Required) and organize projects, training, and achievements in your portfolio.",
        "Explore only active opportunities approved for student access by your institution, with clear explanations of matching skills and eligibility.",
        "Apply to opportunities or register for free and transparently priced training, and track status updates from shared records."
      ]
    },
    faculty: {
      title: "For Faculty",
      summary:
        "Connect with approved industry programs, faculty development opportunities, and collaborative research or consultancy.",
      items: [
        "Register with your name, institutional email, approved institution, department, and designation—no Faculty ID is required.",
        "Your institution reviews and verifies your faculty affiliation before granting faculty-level access.",
        "Explore approved faculty internships, industrial training, FDPs, workshops, mentorship, and live industry projects.",
        "Initiate or respond to research, consultancy, and collaboration requests with shared purpose, dates, and status history.",
        "Register for eligible faculty training programs with clear schedule, delivery mode, seat availability, and fee or Free labeling."
      ]
    },
    company: {
      title: "For Companies",
      summary:
        "Share opportunities for institutional review, manage applications transparently, and partner with faculty and campuses.",
      items: [
        "Register with your company name, business details, official company contact email, and recruiter information; the Platform Admin reviews and verifies company accounts.",
        "Submit jobs, internships, apprenticeships, projects, workshops, mentorship, or training programs to relevant institutions for review.",
        "State clear eligibility, required skills, deadlines, and transparent training fees and currency (or Free).",
        "Manage applicant stages (Applied, Under Review, Shortlisted, Interview, Selected, or Rejected) and respond to institutional event or guest lecture requests."
      ]
    },
    institution: {
      title: "For Institutions",
      summary:
        "Maintain quality and visibility by reviewing company submissions, coordinating events, and monitoring shared outcomes.",
      items: [
        "Register your institution using your institution name and institutional email—no Employee ID is required; the Platform Admin verifies institution accounts.",
        "Review and verify affiliated students and faculty through a focused verification queue with recorded decisions and reasons.",
        "Review incoming company posts and approve, return for edits with feedback, or reject with a recorded reason.",
        "Route approved opportunities to the intended campus, department, course, study year, or faculty audience.",
        "Request and coordinate guest lectures, workshops, or seminars, and track applications, training completion, and collaborations through shared records."
      ]
    }
  };

  const backdrop = document.getElementById("role-modal-backdrop");
  const dialog = backdrop ? backdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("role-modal-title");
  const modalSummary = document.getElementById("role-modal-summary");
  const modalList = document.getElementById("role-modal-list");
  const modalIcon = document.getElementById("role-modal-icon");
  const closeBtn = document.getElementById("role-modal-close");
  const dismissBtn = document.getElementById("role-modal-dismiss");
  const roleButtons = document.querySelectorAll("[data-role-modal]");

  let lastTrigger = null;

  function createCheckSvg() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m9 12 2 2 4-4");
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "10");
    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function openRoleModal(roleKey, triggerEl) {
    const data = ROLE_DETAILS[roleKey];
    if (!data || !backdrop || !dialog || !modalTitle || !modalSummary || !modalList) {
      return;
    }

    lastTrigger = triggerEl || null;
    modalTitle.textContent = data.title;
    modalSummary.textContent = data.summary;

    if (modalIcon && triggerEl) {
      const cardIcon = triggerEl.closest(".role-card")?.querySelector(".icon-box svg");
      modalIcon.innerHTML = cardIcon ? cardIcon.outerHTML : "";
    }

    modalList.innerHTML = "";
    data.items.forEach((text) => {
      const li = document.createElement("li");
      li.appendChild(createCheckSvg());
      const span = document.createElement("span");
      span.textContent = text;
      li.appendChild(span);
      modalList.appendChild(li);
    });

    backdrop.hidden = false;
    backdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dialog.focus();
  }

  function closeRoleModal() {
    if (!backdrop) return;
    backdrop.hidden = true;
    backdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (lastTrigger) {
      lastTrigger.focus();
      lastTrigger = null;
    }
  }

  roleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const roleKey = btn.getAttribute("data-role-modal");
      openRoleModal(roleKey, btn);
    });
  });

  if (closeBtn) closeBtn.addEventListener("click", closeRoleModal);
  if (dismissBtn) dismissBtn.addEventListener("click", closeRoleModal);

  if (backdrop) {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) {
        closeRoleModal();
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (!backdrop || backdrop.hidden) return;
    if (event.key === "Escape") {
      closeRoleModal();
    } else if (event.key === "Tab" && dialog) {
      const focusables = dialog.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
})();
