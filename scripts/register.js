/* ==========================================================================
   Role-First Registration Flow
   Uses shared/validation.js + live /api/catalog and /api/institutes/approved.
   ========================================================================== */

(() => {
  const V = window.PortalValidation;

  const ROLE_NOTES = {
    student:
      "Select an active, Platform Admin-approved institution. New student accounts start in Pending verification and are reviewed by your institution.",
    faculty:
      "Faculty ID is not required. New faculty accounts start in Pending verification and are reviewed by your institution.",
    company:
      "New company accounts start in Pending verification and are reviewed by the Platform Admin before opportunities can be submitted.",
    institution:
      "Employee ID is not required. New institution accounts start in Pending verification and are reviewed by the Platform Admin."
  };

  let selectedRole = null;
  let approvedInstitutes = [];
  let institutesLoaded = false;
  let institutesError = "";
  let catalogData = { departments: [], courses: [], studyYears: [], facultyDesignations: [] };
  const draftValues = {};

  const stepRoleSelect = document.getElementById("step-role-select");
  const stepRoleDetails = document.getElementById("step-role-details");
  const stepConfirmation = document.getElementById("step-confirmation");
  const errorBanner = document.getElementById("register-error-banner");
  const roleButtons = document.querySelectorAll(".role-option[data-role]");
  const continueBtn = document.getElementById("continue-to-details");
  const changeRoleBtn = document.getElementById("change-role-btn");
  const backToRoleBtn = document.getElementById("back-to-role-btn");
  const selectedRoleName = document.getElementById("selected-role-name");
  const fieldsContainer = document.getElementById("role-fields-container");
  const registerForm = document.getElementById("register-form");
  const submitBtn = registerForm ? registerForm.querySelector('button[type="submit"]') : null;
  const confirmationMessage = document.getElementById("confirmation-message");
  const confirmationStatusBadge = document.getElementById("confirmation-status-badge");
  const studentOnboardingGuide = document.getElementById("student-onboarding-guide");
  const facultyOnboardingGuide = document.getElementById("faculty-onboarding-guide");
  const companyOnboardingGuide = document.getElementById("company-onboarding-guide");
  const institutionOnboardingGuide = document.getElementById("institution-onboarding-guide");
  const subtitle = document.getElementById("register-subtitle");

  const ROLE_LABELS = {
    student: "Student",
    faculty: "Faculty member",
    company: "Company recruiter",
    institution: "Institution staff"
  };

  async function loadServerData() {
    try {
      const [instRes, catRes] = await Promise.all([
        fetch("/api/institutes/approved", { headers: { Accept: "application/json" } }),
        fetch("/api/catalog", { headers: { Accept: "application/json" } })
      ]);
      if (instRes.ok) {
        const instData = await instRes.json();
        approvedInstitutes = Array.isArray(instData.institutes) ? instData.institutes : [];
        institutesLoaded = true;
        institutesError = "";
      } else {
        institutesLoaded = false;
        institutesError = "Unable to load the approved institutions directory right now.";
      }
      if (catRes.ok) {
        const cat = await catRes.json();
        catalogData = {
          departments: Array.isArray(cat.departments) ? cat.departments : [],
          courses: Array.isArray(cat.courses) ? cat.courses : [],
          studyYears: Array.isArray(cat.studyYears) ? cat.studyYears : [],
          facultyDesignations: Array.isArray(cat.facultyDesignations) ? cat.facultyDesignations : []
        };
      }
    } catch {
      institutesLoaded = false;
      institutesError =
        "The portal server is required to load approved institutions and submit registration.";
    }
  }

  const dataReadyPromise = loadServerData();

  function showBannerError(message) {
    if (!errorBanner) return;
    if (!message) {
      errorBanner.hidden = true;
      errorBanner.textContent = "";
    } else {
      errorBanner.textContent = message;
      errorBanner.hidden = false;
    }
  }

  function selectRole(roleKey) {
    selectedRole = roleKey;
    roleButtons.forEach((item) => {
      item.setAttribute("aria-checked", String(item.getAttribute("data-role") === roleKey));
    });
    showBannerError("");
  }

  roleButtons.forEach((btn, index) => {
    btn.addEventListener("click", () => selectRole(btn.getAttribute("data-role")));
    btn.addEventListener("keydown", (event) => {
      let nextIndex = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        nextIndex = (index + 1) % roleButtons.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        nextIndex = (index - 1 + roleButtons.length) % roleButtons.length;
      }
      if (nextIndex !== null) {
        event.preventDefault();
        const nextBtn = roleButtons[nextIndex];
        selectRole(nextBtn.getAttribute("data-role"));
        nextBtn.focus();
      }
    });
  });

  function createFieldWrapper(name, labelText, required, fullWidth, hintText) {
    const wrapper = document.createElement("div");
    wrapper.className = fullWidth ? "form-field form-grid__full" : "form-field";

    const label = document.createElement("label");
    label.className = "form-label";
    label.setAttribute("for", `field-${name}`);
    label.textContent = labelText + " ";
    if (required) {
      const req = document.createElement("span");
      req.className = "form-label__required";
      req.setAttribute("aria-hidden", "true");
      req.textContent = "*";
      label.appendChild(req);
    }

    wrapper.appendChild(label);
    return { wrapper, label, hintText };
  }

  function appendHintAndError(wrapper, name, hintText) {
    if (hintText) {
      const hint = document.createElement("span");
      hint.className = "form-hint";
      hint.id = `hint-${name}`;
      hint.textContent = hintText;
      wrapper.appendChild(hint);
    }
    const err = document.createElement("span");
    err.className = "form-error";
    err.id = `error-${name}`;
    err.hidden = true;
    wrapper.appendChild(err);
  }

  function addTextInput(container, config) {
    const { wrapper } = createFieldWrapper(
      config.name,
      config.label,
      config.required,
      config.fullWidth,
      config.hint
    );

    const control =
      config.type === "textarea"
        ? document.createElement("textarea")
        : document.createElement("input");
    control.className = config.type === "textarea" ? "form-textarea" : "form-input";
    if (config.type !== "textarea") {
      control.type = config.type;
      if (config.type === "tel") {
        control.inputMode = "numeric";
        control.maxLength = 10;
        control.pattern = "\\d{10}";
        if (!config.placeholder) control.placeholder = "10-digit number";
      } else if (config.inputMode) {
        control.inputMode = config.inputMode;
      }
      if (config.pattern) control.pattern = config.pattern;
      if (config.maxLength) control.maxLength = config.maxLength;
    }

    control.id = `field-${config.name}`;
    control.name = config.name;
    control.required = Boolean(config.required);
    if (config.autocomplete) control.autocomplete = config.autocomplete;
    if (config.placeholder) control.placeholder = config.placeholder;
    if (draftValues[config.name]) {
      control.value = draftValues[config.name];
    }

    const describedBy = [];
    if (config.hint) describedBy.push(`hint-${config.name}`);
    describedBy.push(`error-${config.name}`);
    control.setAttribute("aria-describedby", describedBy.join(" "));

    wrapper.appendChild(control);
    if (Array.isArray(config.suggestions) && config.suggestions.length > 0 && config.type !== "textarea") {
      const listId = `list-${config.name}`;
      const datalist = document.createElement("datalist");
      datalist.id = listId;
      config.suggestions.forEach((optText) => {
        const opt = document.createElement("option");
        opt.value = optText;
        datalist.appendChild(opt);
      });
      control.setAttribute("list", listId);
      wrapper.appendChild(datalist);
    }
    appendHintAndError(wrapper, config.name, config.hint);
    container.appendChild(wrapper);
    return control;
  }

  function addSearchableInstituteCombobox(container) {
    const { wrapper } = createFieldWrapper(
      "institutionSearch",
      "Approved institution",
      true,
      true,
      "Search and select a registered, active, Platform Admin-approved institution."
    );

    const combobox = document.createElement("div");
    combobox.className = "combobox";

    const hiddenIdInput = document.createElement("input");
    hiddenIdInput.type = "hidden";
    hiddenIdInput.id = "field-institutionId";
    hiddenIdInput.name = "institutionId";
    if (draftValues.institutionId) {
      const matched = approvedInstitutes.find((inst) => inst.id === draftValues.institutionId);
      if (matched) {
        hiddenIdInput.value = matched.id;
      }
    }

    const inputWrap = document.createElement("div");
    inputWrap.className = "combobox__input-wrap";

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.id = "field-institutionSearch";
    searchInput.className = "form-input combobox__input";
    if (hiddenIdInput.value) {
      const matched = approvedInstitutes.find((inst) => inst.id === hiddenIdInput.value);
      if (matched) searchInput.value = matched.name;
    }
    searchInput.setAttribute("role", "combobox");
    searchInput.setAttribute("aria-autocomplete", "list");
    searchInput.setAttribute("aria-expanded", "false");
    searchInput.setAttribute("aria-controls", "institution-listbox");
    searchInput.setAttribute("aria-describedby", "hint-institutionSearch error-institutionId");
    searchInput.autocomplete = "off";
    searchInput.placeholder =
      approvedInstitutes.length > 0
        ? "Type to search approved institutions..."
        : "No approved institutions available";

    if (!institutesLoaded || approvedInstitutes.length === 0) {
      searchInput.disabled = true;
    }

    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.setAttribute("class", "combobox__chevron");
    chevron.setAttribute("width", "16");
    chevron.setAttribute("height", "16");
    chevron.setAttribute("viewBox", "0 0 24 24");
    chevron.setAttribute("fill", "none");
    chevron.setAttribute("stroke", "currentColor");
    chevron.setAttribute("stroke-width", "2");
    chevron.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m6 9 6 6 6-6");
    chevron.appendChild(path);

    const listbox = document.createElement("ul");
    listbox.id = "institution-listbox";
    listbox.className = "combobox__listbox";
    listbox.setAttribute("role", "listbox");
    listbox.hidden = true;

    let activeIndex = -1;
    let currentMatches = [];

    function renderList(filterText) {
      const q = (filterText || "").trim().toLowerCase();
      currentMatches = approvedInstitutes.filter((inst) =>
        inst.name.toLowerCase().includes(q)
      );
      listbox.innerHTML = "";
      activeIndex = -1;

      if (currentMatches.length === 0) {
        const empty = document.createElement("li");
        empty.className = "combobox__empty";
        empty.textContent = "No matching approved institution found.";
        listbox.appendChild(empty);
      } else {
        currentMatches.forEach((inst, idx) => {
          const li = document.createElement("li");
          li.id = `inst-option-${idx}`;
          li.className = "combobox__option";
          li.setAttribute("role", "option");
          li.setAttribute("aria-selected", String(hiddenIdInput.value === inst.id));
          li.textContent = inst.name;
          li.addEventListener("mousedown", (e) => {
            e.preventDefault();
            chooseInstitute(inst);
          });
          listbox.appendChild(li);
        });
      }
      listbox.hidden = false;
      searchInput.setAttribute("aria-expanded", "true");
    }

    function closeList() {
      listbox.hidden = true;
      searchInput.setAttribute("aria-expanded", "false");
      searchInput.removeAttribute("aria-activedescendant");
    }

    function chooseInstitute(inst) {
      hiddenIdInput.value = inst.id;
      searchInput.value = inst.name;
      closeList();
      setFieldError(searchInput, document.getElementById("error-institutionId"), "");
    }

    function highlightOption(idx) {
      const items = listbox.querySelectorAll(".combobox__option");
      items.forEach((el, i) => el.classList.toggle("combobox__option--active", i === idx));
      if (idx >= 0 && items[idx]) {
        searchInput.setAttribute("aria-activedescendant", items[idx].id);
      } else {
        searchInput.removeAttribute("aria-activedescendant");
      }
    }

    searchInput.addEventListener("focus", () => {
      if (approvedInstitutes.length > 0) renderList(searchInput.value);
    });

    searchInput.addEventListener("input", () => {
      // Typing clears prior selection until an approved item is chosen
      const exact = approvedInstitutes.find(
        (inst) => inst.name.toLowerCase() === searchInput.value.trim().toLowerCase()
      );
      hiddenIdInput.value = exact ? exact.id : "";
      renderList(searchInput.value);
    });

    searchInput.addEventListener("keydown", (event) => {
      if (listbox.hidden && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        renderList(searchInput.value);
        return;
      }
      if (event.key === "ArrowDown" && currentMatches.length > 0) {
        event.preventDefault();
        activeIndex = (activeIndex + 1) % currentMatches.length;
        highlightOption(activeIndex);
      } else if (event.key === "ArrowUp" && currentMatches.length > 0) {
        event.preventDefault();
        activeIndex = (activeIndex - 1 + currentMatches.length) % currentMatches.length;
        highlightOption(activeIndex);
      } else if (event.key === "Enter" && !listbox.hidden && activeIndex >= 0) {
        event.preventDefault();
        chooseInstitute(currentMatches[activeIndex]);
      } else if (event.key === "Escape") {
        closeList();
      }
    });

    searchInput.addEventListener("blur", () => {
      setTimeout(closeList, 120);
    });

    inputWrap.appendChild(searchInput);
    inputWrap.appendChild(chevron);
    combobox.appendChild(hiddenIdInput);
    combobox.appendChild(inputWrap);
    combobox.appendChild(listbox);
    wrapper.appendChild(combobox);

    const hint = document.createElement("span");
    hint.className = "form-hint";
    hint.id = "hint-institutionSearch";
    hint.textContent = "Only active institutions approved by the Platform Admin appear in this list.";
    wrapper.appendChild(hint);

    const err = document.createElement("span");
    err.className = "form-error";
    err.id = "error-institutionId";
    err.hidden = true;
    wrapper.appendChild(err);

    container.appendChild(wrapper);
  }

  function renderRoleFields(roleKey) {
    if (!fieldsContainer || !selectedRoleName) return;
    selectedRoleName.textContent = ROLE_LABELS[roleKey] || roleKey;
    fieldsContainer.innerHTML = "";

    const noteEl = document.createElement("div");
    noteEl.className = "notice-banner notice-banner--mint form-grid__full";
    noteEl.textContent = ROLE_NOTES[roleKey];
    fieldsContainer.appendChild(noteEl);

    if (submitBtn) submitBtn.disabled = false;

    if (roleKey === "student" || roleKey === "faculty") {
      if (!institutesLoaded || approvedInstitutes.length === 0) {
        const warn = document.createElement("div");
        warn.className = "auth-alert auth-alert--error form-grid__full";
        warn.style.marginBottom = "0";
        warn.textContent =
          institutesError ||
          "No active, Platform Admin-approved institutions are currently registered. Student and faculty registration cannot be submitted until an institution registers and is approved.";
        fieldsContainer.appendChild(warn);
        if (submitBtn) submitBtn.disabled = true;
      }

      addTextInput(fieldsContainer, {
        name: "fullName",
        label: "Full name",
        type: "text",
        required: true,
        autocomplete: "name"
      });
      addTextInput(fieldsContainer, {
        name: "email",
        label: roleKey === "faculty" ? "Institutional email" : "Email address",
        type: "email",
        required: true,
        autocomplete: "email",
        hint: "Used for sign-in and verification notices."
      });

      if (roleKey === "student") {
        addTextInput(fieldsContainer, {
          name: "phone",
          label: "Phone number",
          type: "tel",
          required: true,
          autocomplete: "tel",
          fullWidth: true,
          hint: "Enter a 10-digit phone number (digits only)."
        });
      } else {
        addTextInput(fieldsContainer, {
          name: "phone",
          label: "Contact phone (optional)",
          type: "tel",
          required: false,
          autocomplete: "tel",
          fullWidth: true,
          hint: "Optional 10-digit phone number (digits only); shared only when you permit it for a collaboration or event."
        });
      }

      addSearchableInstituteCombobox(fieldsContainer);

      addTextInput(fieldsContainer, {
        name: "department",
        label: "Department",
        type: "text",
        required: true,
        placeholder: "e.g. Computer Science & Engineering",
        suggestions: catalogData.departments
      });

      if (roleKey === "student") {
        addTextInput(fieldsContainer, {
          name: "program",
          label: "Course or program",
          type: "text",
          required: true,
          placeholder: "e.g. B.Tech / B.E.",
          suggestions: catalogData.courses
        });
        addTextInput(fieldsContainer, {
          name: "studyYear",
          label: "Study year",
          type: "text",
          required: true,
          placeholder: "e.g. Second Year",
          suggestions: catalogData.studyYears
        });
        addTextInput(fieldsContainer, {
          name: "enrollmentNumber",
          label: "Roll or enrollment number",
          type: "text",
          inputMode: "numeric",
          pattern: "\\d{2,32}",
          maxLength: 32,
          placeholder: "Digits only (e.g. 2023001)",
          required: true,
          hint: "Enter digits only. Checked for uniqueness within your selected institution."
        });
      } else {
        addTextInput(fieldsContainer, {
          name: "designation",
          label: "Designation",
          type: "text",
          required: true,
          placeholder: "e.g. Associate Professor",
          suggestions: catalogData.facultyDesignations
        });
      }
    } else if (roleKey === "company") {
      addTextInput(fieldsContainer, {
        name: "companyName",
        label: "Company name",
        type: "text",
        required: true,
        autocomplete: "organization"
      });
      addTextInput(fieldsContainer, {
        name: "email",
        label: "Official company contact email",
        type: "email",
        required: true,
        hint: "Official company domain email used for sign-in and Platform Admin verification."
      });
      addTextInput(fieldsContainer, {
        name: "industry",
        label: "Industry (optional)",
        type: "text",
        required: false,
        placeholder: "e.g. Software & Cloud Engineering"
      });
      addTextInput(fieldsContainer, {
        name: "location",
        label: "Location (optional)",
        type: "text",
        required: false,
        placeholder: "e.g. Bengaluru, India"
      });
      addTextInput(fieldsContainer, {
        name: "website",
        label: "Company website (optional)",
        type: "url",
        required: false,
        fullWidth: true,
        placeholder: "https://example.com"
      });
      addTextInput(fieldsContainer, {
        name: "businessDetails",
        label: "Business details",
        type: "textarea",
        required: true,
        fullWidth: true,
        hint: "Industry focus, organization overview, and official registration details."
      });
      addTextInput(fieldsContainer, {
        name: "recruiterName",
        label: "Recruiter name",
        type: "text",
        required: true,
        autocomplete: "name"
      });
      addTextInput(fieldsContainer, {
        name: "recruiterRole",
        label: "Recruiter role or title",
        type: "text",
        required: true
      });
      addTextInput(fieldsContainer, {
        name: "recruiterPhone",
        label: "Recruiter contact phone",
        type: "tel",
        required: true,
        fullWidth: true,
        hint: "Enter a 10-digit phone number (digits only)."
      });
    } else if (roleKey === "institution") {
      addTextInput(fieldsContainer, {
        name: "institutionName",
        label: "Institution name",
        type: "text",
        required: true,
        fullWidth: true,
        hint: "Entering an institution name does not prove affiliation; Platform Admin verifies the institution account."
      });
      addTextInput(fieldsContainer, {
        name: "fullName",
        label: "Staff member's name (optional)",
        type: "text",
        required: false,
        autocomplete: "name"
      });
      addTextInput(fieldsContainer, {
        name: "email",
        label: "Institutional email",
        type: "email",
        required: true,
        autocomplete: "email",
        hint: "Official institutional email used for sign-in and Platform Admin verification."
      });
      addTextInput(fieldsContainer, {
        name: "phone",
        label: "Contact phone (optional)",
        type: "tel",
        required: false,
        autocomplete: "tel",
        fullWidth: true,
        hint: "Optional 10-digit office or coordinator contact number (digits only)."
      });
    }
  }

  function saveCurrentDrafts() {
    if (!registerForm) return;
    const formData = new FormData(registerForm);
    formData.forEach((value, key) => {
      if (key !== "password" && key !== "passwordConfirm" && typeof value === "string") {
        draftValues[key] = value;
      }
    });
  }

  function showRoleStep() {
    saveCurrentDrafts();
    showBannerError("");
    stepRoleDetails.hidden = true;
    stepConfirmation.hidden = true;
    stepRoleSelect.hidden = false;
    if (subtitle) {
      subtitle.textContent =
        "Choose your role first so we can ask for the identity and affiliation details needed for your workspace.";
    }
  }

  async function showDetailsStep() {
    if (!selectedRole || !ROLE_LABELS[selectedRole]) {
      showBannerError("Please select a role before continuing.");
      return;
    }
    showBannerError("");
    await dataReadyPromise;
    renderRoleFields(selectedRole);
    stepRoleSelect.hidden = true;
    stepConfirmation.hidden = true;
    stepRoleDetails.hidden = false;
    if (subtitle) {
      subtitle.textContent =
        "Complete your required role details. Verification status starts as Pending verification and is updated only by the authorized reviewer.";
    }
    const firstInput = fieldsContainer.querySelector("input:not([type='hidden']):not([disabled]), select, textarea");
    if (firstInput) firstInput.focus();
  }

  if (continueBtn) continueBtn.addEventListener("click", showDetailsStep);
  if (changeRoleBtn) changeRoleBtn.addEventListener("click", showRoleStep);
  if (backToRoleBtn) backToRoleBtn.addEventListener("click", showRoleStep);

  document.querySelectorAll("[data-toggle-password]").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const targetId = toggle.getAttribute("data-toggle-password");
      const input = document.getElementById(targetId);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.textContent = show ? "Hide" : "Show";
      toggle.setAttribute("aria-pressed", String(show));
    });
  });

  function setFieldError(input, errorEl, message) {
    if (!errorEl) return;
    if (message) {
      if (input) input.setAttribute("aria-invalid", "true");
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      if (input) input.removeAttribute("aria-invalid");
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
  }

  function clearAllFieldErrors() {
    if (!registerForm) return;
    registerForm.querySelectorAll("[aria-invalid='true']").forEach((el) => {
      el.removeAttribute("aria-invalid");
    });
    registerForm.querySelectorAll(".form-error").forEach((el) => {
      el.textContent = "";
      el.hidden = true;
    });
  }

  function applyFieldErrors(errors) {
    let firstInvalid = null;
    Object.entries(errors || {}).forEach(([fieldName, msg]) => {
      if (fieldName === "_form" || fieldName === "role") return;
      const input =
        fieldName === "institutionId"
          ? document.getElementById("field-institutionSearch")
          : fieldName === "password"
            ? document.getElementById("reg-password")
            : fieldName === "passwordConfirm"
              ? document.getElementById("reg-password-confirm")
              : document.getElementById(`field-${fieldName}`);
      const errorEl =
        fieldName === "password"
          ? document.getElementById("reg-password-error")
          : fieldName === "passwordConfirm"
            ? document.getElementById("reg-password-confirm-error")
            : document.getElementById(`error-${fieldName}`);
      setFieldError(input, errorEl, msg);
      if (input && !firstInvalid) firstInvalid = input;
    });
    return firstInvalid;
  }

  function collectFormPayload() {
    const payload = { role: selectedRole };
    const formData = new FormData(registerForm);
    formData.forEach((value, key) => {
      if (key !== "institutionSearch") {
        payload[key] = typeof value === "string" ? value : "";
      }
    });
    return payload;
  }

  if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      showBannerError("");
      clearAllFieldErrors();

      if (!selectedRole || !V) return;

      const payload = collectFormPayload();
      const validationResult = V.validateRegistrationPayload(payload, {
        approvedInstitutes: approvedInstitutes.map((inst) => ({
          ...inst,
          isActive: true,
          verificationStatus: "Verified"
        })),
        requirePasswordConfirm: true,
        requireInstitutionStaffDetails: false
      });

      if (!validationResult.valid) {
        const errorList = Object.entries(validationResult.errors || {})
          .filter(([k]) => k !== "_form" && k !== "role")
          .map(([, msg]) => msg);
        const summary =
          validationResult.errors._form ||
          (errorList.length > 0
            ? `Please fix the highlighted fields: ${errorList.slice(0, 3).join(" ")}`
            : "Please fix the highlighted fields before submitting.");
        showBannerError(summary);
        const firstInvalid = applyFieldErrors(validationResult.errors);
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (!res.ok) {
          showBannerError(data.error || "Unable to submit registration.");
          const firstInvalid = applyFieldErrors(data.errors || {});
          if (firstInvalid) firstInvalid.focus();
          return;
        }

        stepRoleDetails.hidden = true;
        stepConfirmation.hidden = false;
        if (confirmationStatusBadge && data.user) {
          confirmationStatusBadge.textContent = data.user.verificationStatus;
        }
        if (confirmationMessage) {
          const reviewerNote =
            selectedRole === "student" || selectedRole === "faculty"
              ? "Your selected institution will review your affiliation before granting workspace access."
              : "The Platform Admin will review your organization details before granting workspace access.";
          confirmationMessage.textContent = `${data.message} ${reviewerNote}`;
        }
        if (studentOnboardingGuide) {
          studentOnboardingGuide.hidden = selectedRole !== "student";
        }
        if (facultyOnboardingGuide) {
          facultyOnboardingGuide.hidden = selectedRole !== "faculty";
        }
        if (companyOnboardingGuide) {
          companyOnboardingGuide.hidden = selectedRole !== "company";
        }
        if (institutionOnboardingGuide) {
          institutionOnboardingGuide.hidden = selectedRole !== "institution";
        }
      } catch {
        showBannerError("Could not reach the portal server. Make sure the server is running and try again.");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();
