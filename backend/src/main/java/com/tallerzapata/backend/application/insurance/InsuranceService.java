package com.tallerzapata.backend.application.insurance;

import com.tallerzapata.backend.api.insurance.*;
import com.tallerzapata.backend.application.casefile.CaseAuditService;
import com.tallerzapata.backend.application.casefile.DocumentationWorkflowStateService;
import com.tallerzapata.backend.application.casefile.InsuranceRepairCasePolicy;
import com.tallerzapata.backend.application.casefile.LawyerThirdPartyOwnership;
import com.tallerzapata.backend.application.casefile.todoriskstate.TodoRiesgoEffectiveStateRecalculator;
import com.tallerzapata.backend.application.common.ConflictException;
import com.tallerzapata.backend.application.common.DomainConflictException;
import com.tallerzapata.backend.application.common.ResourceNotFoundException;
import com.tallerzapata.backend.application.recovery.FranchiseRecoveryService;
import com.tallerzapata.backend.application.security.CaseAccessControlService;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CasePersonRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseRepository;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseTypeEntity;
import com.tallerzapata.backend.infrastructure.persistence.casefile.CaseTypeRepository;
import com.tallerzapata.backend.infrastructure.persistence.budget.BudgetEntity;
import com.tallerzapata.backend.infrastructure.persistence.budget.BudgetItemEntity;
import com.tallerzapata.backend.infrastructure.persistence.budget.BudgetItemRepository;
import com.tallerzapata.backend.infrastructure.persistence.budget.BudgetRepository;
import com.tallerzapata.backend.infrastructure.persistence.budget.CasePartEntity;
import com.tallerzapata.backend.infrastructure.persistence.budget.CasePartRepository;
import com.tallerzapata.backend.infrastructure.persistence.budget.PartSupplierQuoteEntity;
import com.tallerzapata.backend.infrastructure.persistence.budget.PartSupplierQuoteRepository;
import com.tallerzapata.backend.infrastructure.persistence.finance.FinancialMovementEntity;
import com.tallerzapata.backend.infrastructure.persistence.finance.FinancialMovementRepository;
import com.tallerzapata.backend.infrastructure.persistence.insurance.*;
import com.tallerzapata.backend.infrastructure.persistence.notification.NotificationEntity;
import com.tallerzapata.backend.infrastructure.persistence.notification.NotificationRepository;
import com.tallerzapata.backend.infrastructure.persistence.person.PersonEntity;
import com.tallerzapata.backend.infrastructure.persistence.person.PersonRepository;
import com.tallerzapata.backend.infrastructure.persistence.provider.ProviderRepository;
import com.tallerzapata.backend.infrastructure.persistence.vehicle.VehicleRepository;
import com.tallerzapata.backend.infrastructure.persistence.security.UserRoleRepository;
import com.tallerzapata.backend.infrastructure.persistence.todoriskstate.TodoRiesgoStateFactsRepository;
import com.tallerzapata.backend.infrastructure.security.AuthenticatedUser;
import com.tallerzapata.backend.infrastructure.security.CurrentUserService;
import jakarta.servlet.http.HttpServletRequest;
import com.fasterxml.jackson.databind.JsonNode;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class InsuranceService {
    private final InsuranceRepairCasePolicy insuranceRepairCasePolicy = new InsuranceRepairCasePolicy();
    private final InsuranceCompanyRepository companyRepository;
    private final InsuranceCompanyContactRepository companyContactRepository;
    private final InsuranceRoleContactRepository roleContactRepository;
    private final PersonRepository personRepository;
    private final VehicleRepository vehicleRepository;
    private final CaseRepository caseRepository;
    private final CaseTypeRepository caseTypeRepository;
    private final CasePersonRepository casePersonRepository;
    private final CaseInsuranceRepository caseInsuranceRepository;
    private final InsuranceProcessingRepository insuranceProcessingRepository;
    private final BelowMinimumAgreementApprovalRepository belowMinimumAgreementApprovalRepository;
    private final CaseFranchiseRepository caseFranchiseRepository;
    private final InsuranceModalityRepository modalityRepository;
    private final InsuranceOpinionRepository opinionRepository;
    private final InsuranceQuotationStatusRepository quotationStatusRepository;
    private final InsurancePartsAuthorizationRepository partsAuthorizationRepository;
    private final FranchiseStatusRepository franchiseStatusRepository;
    private final FranchiseRecoveryTypeRepository franchiseRecoveryTypeRepository;
    private final FranchiseOpinionRepository franchiseOpinionRepository;
    private final CaseCleasRepository caseCleasRepository;
    private final CaseThirdPartyRepository caseThirdPartyRepository;
    private final CleasScopeRepository cleasScopeRepository;
    private final CleasOpinionRepository cleasOpinionRepository;
    private final PaymentStatusRepository paymentStatusRepository;
    private final ThirdPartyDocumentationStatusRepository thirdPartyDocumentationStatusRepository;
    private final PartsProvisionModeRepository partsProvisionModeRepository;
    private final CaseLegalRepository caseLegalRepository;
    private final LegalNewsRepository legalNewsRepository;
    private final LegalExpenseRepository legalExpenseRepository;
    private final LegalProcessorRepository legalProcessorRepository;
    private final LegalClaimantRepository legalClaimantRepository;
    private final LegalInstanceRepository legalInstanceRepository;
    private final LegalClosureReasonRepository legalClosureReasonRepository;
    private final LegalExpensePayerRepository legalExpensePayerRepository;
    private final CurrentUserService currentUserService;
    private final CaseAccessControlService accessControlService;
    private final CaseAuditService caseAuditService;
    private final TodoRiesgoStateFactsRepository todoRiesgoStateFactsRepository;
    private final ProviderRepository providerRepository;
    private final BudgetRepository budgetRepository;
    private final BudgetItemRepository budgetItemRepository;
    private final CasePartRepository casePartRepository;
    private final CasePartsInclusionPolicy casePartsInclusionPolicy;
    private final PartSupplierQuoteRepository partSupplierQuoteRepository;
    private final FinancialMovementRepository financialMovementRepository;
    private final FranchiseRecoveryService franchiseRecoveryService;
    private final TodoRiesgoEffectiveStateRecalculator todoRiesgoEffectiveStateRecalculator;
    private final UserRoleRepository userRoleRepository;
    private final NotificationRepository notificationRepository;
    private final LegalLesionadoRepository legalLesionadoRepository;
    private final LesionadoEsTypeRepository lesionadoEsTypeRepository;
    @Autowired
    private LawyerThirdPartyIncidentRepository lawyerThirdPartyIncidentRepository;
    @Autowired
    private LawyerThirdPartyOwnership lawyerThirdPartyOwnership;
    private final DocumentationWorkflowStateService documentationWorkflowStateService;

    private static final String ADMIN_ROLE_CODE = "ROLE_ADMIN";

    public InsuranceService(InsuranceCompanyRepository companyRepository, InsuranceCompanyContactRepository companyContactRepository, InsuranceRoleContactRepository roleContactRepository, PersonRepository personRepository, VehicleRepository vehicleRepository, CaseRepository caseRepository, CaseTypeRepository caseTypeRepository, CasePersonRepository casePersonRepository, CaseInsuranceRepository caseInsuranceRepository, InsuranceProcessingRepository insuranceProcessingRepository, BelowMinimumAgreementApprovalRepository belowMinimumAgreementApprovalRepository, CaseFranchiseRepository caseFranchiseRepository, InsuranceModalityRepository modalityRepository, InsuranceOpinionRepository opinionRepository, InsuranceQuotationStatusRepository quotationStatusRepository, InsurancePartsAuthorizationRepository partsAuthorizationRepository, FranchiseStatusRepository franchiseStatusRepository, FranchiseRecoveryTypeRepository franchiseRecoveryTypeRepository, FranchiseOpinionRepository franchiseOpinionRepository, CaseCleasRepository caseCleasRepository, CaseThirdPartyRepository caseThirdPartyRepository, CleasScopeRepository cleasScopeRepository, CleasOpinionRepository cleasOpinionRepository, PaymentStatusRepository paymentStatusRepository, ThirdPartyDocumentationStatusRepository thirdPartyDocumentationStatusRepository, PartsProvisionModeRepository partsProvisionModeRepository, CaseLegalRepository caseLegalRepository, LegalNewsRepository legalNewsRepository, LegalExpenseRepository legalExpenseRepository, LegalProcessorRepository legalProcessorRepository, LegalClaimantRepository legalClaimantRepository, LegalInstanceRepository legalInstanceRepository, LegalClosureReasonRepository legalClosureReasonRepository, LegalExpensePayerRepository legalExpensePayerRepository, CurrentUserService currentUserService, CaseAccessControlService accessControlService, CaseAuditService caseAuditService, TodoRiesgoEffectiveStateRecalculator todoRiesgoEffectiveStateRecalculator, TodoRiesgoStateFactsRepository todoRiesgoStateFactsRepository, ProviderRepository providerRepository, BudgetRepository budgetRepository, BudgetItemRepository budgetItemRepository, CasePartRepository casePartRepository, CasePartsInclusionPolicy casePartsInclusionPolicy, PartSupplierQuoteRepository partSupplierQuoteRepository, FinancialMovementRepository financialMovementRepository, FranchiseRecoveryService franchiseRecoveryService, UserRoleRepository userRoleRepository, NotificationRepository notificationRepository, LegalLesionadoRepository legalLesionadoRepository, LesionadoEsTypeRepository lesionadoEsTypeRepository, DocumentationWorkflowStateService documentationWorkflowStateService) {
        this.companyRepository = companyRepository;
        this.companyContactRepository = companyContactRepository;
        this.roleContactRepository = roleContactRepository;
        this.personRepository = personRepository;
        this.vehicleRepository = vehicleRepository;
        this.caseRepository = caseRepository;
        this.caseTypeRepository = caseTypeRepository;
        this.casePersonRepository = casePersonRepository;
        this.caseInsuranceRepository = caseInsuranceRepository;
        this.insuranceProcessingRepository = insuranceProcessingRepository;
        this.belowMinimumAgreementApprovalRepository = belowMinimumAgreementApprovalRepository;
        this.caseFranchiseRepository = caseFranchiseRepository;
        this.modalityRepository = modalityRepository;
        this.opinionRepository = opinionRepository;
        this.quotationStatusRepository = quotationStatusRepository;
        this.partsAuthorizationRepository = partsAuthorizationRepository;
        this.franchiseStatusRepository = franchiseStatusRepository;
        this.franchiseRecoveryTypeRepository = franchiseRecoveryTypeRepository;
        this.franchiseOpinionRepository = franchiseOpinionRepository;
        this.caseCleasRepository = caseCleasRepository;
        this.caseThirdPartyRepository = caseThirdPartyRepository;
        this.cleasScopeRepository = cleasScopeRepository;
        this.cleasOpinionRepository = cleasOpinionRepository;
        this.paymentStatusRepository = paymentStatusRepository;
        this.thirdPartyDocumentationStatusRepository = thirdPartyDocumentationStatusRepository;
        this.partsProvisionModeRepository = partsProvisionModeRepository;
        this.caseLegalRepository = caseLegalRepository;
        this.legalNewsRepository = legalNewsRepository;
        this.legalExpenseRepository = legalExpenseRepository;
        this.legalProcessorRepository = legalProcessorRepository;
        this.legalClaimantRepository = legalClaimantRepository;
        this.legalInstanceRepository = legalInstanceRepository;
        this.legalClosureReasonRepository = legalClosureReasonRepository;
        this.legalExpensePayerRepository = legalExpensePayerRepository;
        this.currentUserService = currentUserService;
        this.accessControlService = accessControlService;
        this.caseAuditService = caseAuditService;
        this.todoRiesgoStateFactsRepository = todoRiesgoStateFactsRepository;
        this.providerRepository = providerRepository;
        this.budgetRepository = budgetRepository;
        this.budgetItemRepository = budgetItemRepository;
        this.casePartRepository = casePartRepository;
        this.casePartsInclusionPolicy = casePartsInclusionPolicy;
        this.partSupplierQuoteRepository = partSupplierQuoteRepository;
        this.financialMovementRepository = financialMovementRepository;
        this.franchiseRecoveryService = franchiseRecoveryService;
        this.todoRiesgoEffectiveStateRecalculator = todoRiesgoEffectiveStateRecalculator;
        this.userRoleRepository = userRoleRepository;
        this.notificationRepository = notificationRepository;
        this.legalLesionadoRepository = legalLesionadoRepository;
        this.lesionadoEsTypeRepository = lesionadoEsTypeRepository;
        this.documentationWorkflowStateService = documentationWorkflowStateService;
    }

    @Transactional(readOnly = true)
    public List<InsuranceCompanyResponse> listCompanies(String q, Boolean active) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.ver");
        return companyRepository.search(q == null ? "" : q.trim(), active == null ? true : active).stream().map(this::toCompanyResponse).toList();
    }

    @Transactional(readOnly = true)
    public InsuranceCompanyResponse getCompany(Long companyId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.ver");
        return toCompanyResponse(requireCompany(companyId));
    }

    @Transactional
    public InsuranceCompanyResponse createCompany(InsuranceCompanyCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.crear");
        String code = blankToNull(request.code());
        if (code != null && companyRepository.existsByCodeIgnoreCase(code)) throw new ConflictException("Ya existe la compania con codigo " + request.code());
        InsuranceCompanyEntity entity = new InsuranceCompanyEntity();
        entity.setCode(code == null ? "AUTO-" + java.util.UUID.randomUUID() : code.toUpperCase());
        entity.setName(request.name().trim());
        entity.setTaxId(blankToNull(request.taxId()));
        entity.setRequiresRepairPhotos(Boolean.TRUE.equals(request.requiresRepairPhotos()));
        entity.setExpectedPaymentDays(request.expectedPaymentDays());
        entity.setActive(request.active() == null || request.active());
        entity = companyRepository.save(entity);
        caseAuditService.register(currentUser.id(), null, "companias_seguro", entity.getId(), "crear_compania_seguro", null, caseAuditService.toJson(Map.of("companyCode", entity.getCode())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCompanyResponse(entity);
    }

    @Transactional
    public InsuranceCompanyResponse updateCompany(Long companyId, InsuranceCompanyUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.crear");
        InsuranceCompanyEntity entity = requireCompany(companyId);
        String code = normalizeCode(request.code());
        if (!entity.getCode().equalsIgnoreCase(code) && companyRepository.existsByCodeIgnoreCase(code)) throw new ConflictException("Ya existe la compania con codigo " + code);
        entity.setCode(code); entity.setName(request.name().trim()); entity.setTaxId(blankToNull(request.taxId()));
        entity.setRequiresRepairPhotos(Boolean.TRUE.equals(request.requiresRepairPhotos())); entity.setExpectedPaymentDays(request.expectedPaymentDays());
        entity = companyRepository.save(entity);
        caseAuditService.register(currentUser.id(), null, "companias_seguro", entity.getId(), "actualizar_compania_seguro", null, caseAuditService.toJson(Map.of("companyCode", entity.getCode())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCompanyResponse(entity);
    }

    @Transactional
    public InsuranceCompanyResponse deactivateCompany(Long companyId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.crear");
        InsuranceCompanyEntity entity = requireCompany(companyId); entity.setActive(false);
        caseAuditService.register(currentUser.id(), null, "companias_seguro", entity.getId(), "desactivar_compania_seguro", null, caseAuditService.toJson(Map.of("companyCode", entity.getCode())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCompanyResponse(entity);
    }

    @Transactional(readOnly = true)
    public List<InsuranceCompanyContactResponse> listCompanyContacts(Long companyId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.ver");
        requireCompany(companyId);
        return companyContactRepository.findByCompanyIdOrderByIdAsc(companyId).stream().map(this::toCompanyContactResponse).toList();
    }

    @Transactional
    public InsuranceCompanyContactResponse createCompanyContact(Long companyId, InsuranceCompanyContactCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.crear");
        requireCompany(companyId);
        if (!personRepository.existsById(request.personId())) throw new ResourceNotFoundException("No existe la persona " + request.personId());
        String contactRoleCode = normalizeCode(request.contactRoleCode());
        if (!roleContactRepository.existsByCodeAndActiveTrue(contactRoleCode)) throw new ConflictException("contactRoleCode no permitido: " + request.contactRoleCode());
        if (companyContactRepository.existsByCompanyIdAndPersonIdAndContactRoleCode(companyId, request.personId(), contactRoleCode)) throw new ConflictException("El contacto ya existe para esa compania");
        InsuranceCompanyContactEntity entity = new InsuranceCompanyContactEntity();
        entity.setCompanyId(companyId);
        entity.setPersonId(request.personId());
        entity.setContactRoleCode(contactRoleCode);
        entity = companyContactRepository.save(entity);
        caseAuditService.register(currentUser.id(), null, "companias_contactos", entity.getId(), "crear_contacto_compania", null, caseAuditService.toJson(Map.of("companyId", companyId, "personId", request.personId())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCompanyContactResponse(entity);
    }

    @Transactional
    public void deleteCompanyContact(Long companyId, Long contactId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        accessControlService.requirePermission(currentUser, "seguro.crear");
        requireCompany(companyId);
        InsuranceCompanyContactEntity entity = companyContactRepository.findById(contactId).orElseThrow(() -> new ResourceNotFoundException("No existe el contacto " + contactId));
        if (!entity.getCompanyId().equals(companyId)) throw new ConflictException("El contacto no pertenece a la compania indicada");
        companyContactRepository.delete(entity);
        caseAuditService.register(currentUser.id(), null, "companias_contactos", contactId, "eliminar_contacto_compania", caseAuditService.toJson(Map.of("companyId", companyId, "personId", entity.getPersonId())), null, caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
    }

    @Transactional(readOnly = true)
    public CaseInsuranceResponse getCaseInsurance(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireInsuranceAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return caseInsuranceRepository.findByCaseId(caseId)
                .map(entity -> toCaseInsuranceResponse(entity, allowsCleasThirdParty(caseEntity))).orElse(null);
    }

    @Transactional
    public CaseInsuranceResponse upsertCaseInsurance(Long caseId, CaseInsuranceUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireInsuranceAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        if (!allowsCleasThirdParty(caseEntity) && (request.thirdPartyCompanyId() != null || !isBlank(request.cleasNumber()))) {
            throw new ConflictException("Datos de CLEAS o tercero no aplican a casos GRANIZO");
        }
        requireCompany(request.insuranceCompanyId());
        if (request.thirdPartyCompanyId() != null) requireCompany(request.thirdPartyCompanyId());
        Long tramitadorCasePersonId = resolveCasePersonId(caseId, request.insuranceCompanyId(), request.processorPersonId(), "TRAMITADOR");
        Long inspectorCasePersonId = resolveCasePersonId(caseId, request.insuranceCompanyId(), request.inspectorPersonId(), "INSPECTOR");

        CaseInsuranceEntity entity = caseInsuranceRepository.findByCaseId(caseId).orElseGet(CaseInsuranceEntity::new);
        entity.setCaseId(caseId);
        entity.setInsuranceCompanyId(request.insuranceCompanyId());
        entity.setPolicyNumber(blankToNull(request.policyNumber()));
        entity.setCertificateNumber(blankToNull(request.certificateNumber()));
        entity.setCoverageDetail(blankToNull(request.coverageDetail()));
        entity.setThirdPartyCompanyId(request.thirdPartyCompanyId());
        entity.setCleasNumber(blankToNull(request.cleasNumber()));
        entity.setClaimNumber(blankToNull(request.claimNumber()));
        entity.setProcessorCasePersonId(tramitadorCasePersonId);
        entity.setInspectorCasePersonId(inspectorCasePersonId);
        entity = caseInsuranceRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_seguro", entity.getId(), "upsert_caso_seguro", null, caseAuditService.toJson(Map.of("insuranceCompanyId", entity.getInsuranceCompanyId())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCaseInsuranceResponse(entity, allowsCleasThirdParty(caseEntity));
    }

    @Transactional(readOnly = true)
    public InsuranceProcessingResponse getCaseInsuranceProcessing(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireInsuranceAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return insuranceProcessingRepository.findByCaseId(caseId)
                .map(this::toInsuranceProcessingResponse)
                .orElseGet(() -> toInsuranceProcessingProjection(caseId));
    }

    @Transactional
    public InsuranceProcessingResponse patchCaseInsuranceProcessing(Long caseId, InsuranceProcessingPatchRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireInsuranceAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        InsuranceProcessingEntity entity = insuranceProcessingRepository.findByCaseId(caseId).orElseGet(InsuranceProcessingEntity::new);
        if (request.expectedVersion() != null && !request.expectedVersion().equals(entity.getVersion() == null ? 0L : entity.getVersion())) {
            throw new DomainConflictException("PROCESSING_VERSION_CONFLICT", "La tramitacion fue modificada por otro usuario", Map.of("expectedVersion", request.expectedVersion(), "actualVersion", entity.getVersion() == null ? 0L : entity.getVersion()));
        }
        entity.setCaseId(caseId);
        boolean cleas = "CLEAS".equals(caseTypeCode(caseEntity));
        boolean lawyerThirdPartyClaim = insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity));
        String previousPartsAuthorizationCode = entity.getPartsAuthorizationCode();
        applyPatch(entity, request, cleas);
        if (entity.getPresentedAt() == null && hasOperationalPatch(request, cleas, lawyerThirdPartyClaim)) {
            throw new DomainConflictException("PROCESSING_PRESENTATION_DATE_REQUIRED", "Debe registrar la fecha de presentacion antes de continuar la tramitacion", Map.of());
        }

        ProcessingDerivatives derivatives = cleas ? cleasProcessingDerivatives(entity) : processingDerivatives(caseId, entity.getAgreedAmount());
        // Un null explicito limpia la autorizacion: el guard solo aplica cuando se ENVIA un valor.
        if (request.has("partsAuthorizationCode") && request.partsAuthorizationCode() != null && !request.partsAuthorizationCode().isNull() && !Boolean.TRUE.equals(derivatives.includesParts())) {
            throw new DomainConflictException("PROCESSING_PARTS_AUTHORIZATION_REQUIRES_PARTS", "La autorizacion de repuestos requiere que el caso lleve repuestos", Map.of());
        }
        Map<String, Object> belowMinimumAudit = null;
        BelowMinimumAgreementApprovalEntity belowMinimumApproval = null;
        if (request.has("agreedAmount") && entity.getAgreedAmount() != null && derivatives.minimumCloseAmount() != null && entity.getAgreedAmount().compareTo(derivatives.minimumCloseAmount()) < 0) {
            BigDecimal difference = derivatives.minimumCloseAmount().subtract(entity.getAgreedAmount());
            Map<String, Object> amounts = CaseAuditService.auditMap("agreedAmount", entity.getAgreedAmount(), "minimumCloseAmount", derivatives.minimumCloseAmount(), "difference", difference);
            String reason = blankToNull(request.belowMinimumReason());
            if (reason == null) {
                throw new DomainConflictException("PROCESSING_AMOUNT_BELOW_MINIMUM_CONFIRMATION_REQUIRED", "El monto acordado es inferior al minimo de cierre", amounts);
            }
            belowMinimumApproval = belowMinimumAgreementApprovalRepository.findByCaseId(caseId).orElseGet(BelowMinimumAgreementApprovalEntity::new);
            belowMinimumApproval.setCaseId(caseId);
            belowMinimumApproval.setProposedAmount(entity.getAgreedAmount());
            belowMinimumApproval.setExpectedMinimumAmount(derivatives.minimumCloseAmount());
            belowMinimumApproval.setRequestedByUserId(currentUser.id());
            belowMinimumApproval.setReason(reason);
            belowMinimumApproval.setRequestedAt(LocalDateTime.now());
            belowMinimumApproval.setStatus("PENDIENTE");
            belowMinimumApproval.setDecidedAt(null);
            belowMinimumApproval.setApprovedByAdminId(null);
            belowMinimumAudit = CaseAuditService.auditMap("agreedAmount", entity.getAgreedAmount(), "minimumCloseAmount", derivatives.minimumCloseAmount(), "difference", difference, "status", "PENDIENTE", "reason", reason);
        }
        if ((request.has("agreementDate") || request.has("passedToPaymentsAt")) && hasPendingBelowMinimumApproval(caseId, entity.getAgreedAmount(), derivatives.minimumCloseAmount(), belowMinimumApproval)) {
            throw new DomainConflictException("PROCESSING_AMOUNT_BELOW_MINIMUM_APPROVAL_PENDING", "El acuerdo por debajo del minimo requiere aprobacion de un administrador global antes de confirmar o avanzar", Map.of());
        }
        entity = insuranceProcessingRepository.save(entity);
        Map<String, Object> auditSnapshot = CaseAuditService.auditMap("modalityCode", entity.getModalityCode(), "quotationStatusCode", entity.getQuotationStatusCode());
        Map<String, Object> auditBefore = null;
        if (request.has("partsAuthorizationCode")) {
            auditBefore = CaseAuditService.auditMap("partsAuthorizationCode", previousPartsAuthorizationCode);
            auditSnapshot.put("partsAuthorizationCode", entity.getPartsAuthorizationCode());
        }
        if (belowMinimumAudit != null) {
            auditSnapshot.putAll(belowMinimumAudit);
        }
        caseAuditService.register(currentUser.id(), caseId, "caso_tramitacion_seguro", entity.getId(), "patch_tramitacion_seguro", caseAuditService.toJson(auditBefore), caseAuditService.toJson(auditSnapshot), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        if (belowMinimumAudit != null) {
            belowMinimumAgreementApprovalRepository.save(belowMinimumApproval);
            notifyAdminsOfBelowMinimumAgreement(caseEntity, entity, derivatives.minimumCloseAmount(), belowMinimumApproval.getReason());
        }
        // El cambio de tramitacion alimenta la proyeccion de estado efectivo. El PATCH es parcial
        // (el front solo envia campos cambiados): se merguea con los facts vigentes para no pisar
        // fechas que este request no trae.
        if (request.has("agreementDate") || request.has("passedToPaymentsAt")) {
            var facts = todoRiesgoStateFactsRepository.findById(caseId).orElse(null);
            LocalDate agreementDate = request.has("agreementDate") ? dateValue(request.agreementDate(), "agreementDate") : (facts == null ? null : facts.getAgreementDate());
            LocalDate passedToPaymentsAt = request.has("passedToPaymentsAt") ? dateValue(request.passedToPaymentsAt(), "passedToPaymentsAt") : (facts == null ? null : facts.getPassedToPaymentsDate());
            todoRiesgoEffectiveStateRecalculator.recordInsuranceProcedureFacts(caseId, agreementDate, passedToPaymentsAt, currentUser.id());
        } else {
            todoRiesgoEffectiveStateRecalculator.recalculate(caseId);
        }
        return toInsuranceProcessingResponse(entity);
    }

    @Transactional
    public InsuranceProcessingResponse approveBelowMinimumAgreement(Long caseId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        if (!accessControlService.hasGlobalScope(currentUser)) {
            throw new com.tallerzapata.backend.application.common.ForbiddenException("Solo un administrador global puede aprobar acuerdos por debajo del minimo");
        }
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireInsuranceAllowed(caseEntity);
        BelowMinimumAgreementApprovalEntity approval = belowMinimumAgreementApprovalRepository.findByCaseId(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe una solicitud de aprobacion pendiente"));
        if (!"PENDIENTE".equals(approval.getStatus())) throw new ConflictException("La solicitud ya fue decidida");
        InsuranceProcessingEntity processing = insuranceProcessingRepository.findByCaseId(caseId)
                .orElseThrow(() -> new ConflictException("No existe una propuesta de acuerdo para aprobar"));
        ProcessingDerivatives derivatives = "CLEAS".equals(caseTypeCode(caseEntity)) ? cleasProcessingDerivatives(processing) : processingDerivatives(caseId, processing.getAgreedAmount());
        if (!sameAmount(processing.getAgreedAmount(), approval.getProposedAmount()) || !sameAmount(derivatives.minimumCloseAmount(), approval.getExpectedMinimumAmount()) || processing.getAgreedAmount().compareTo(derivatives.minimumCloseAmount()) >= 0) {
            throw new ConflictException("La propuesta ya no coincide con el acuerdo por debajo del minimo pendiente");
        }
        approval.setStatus("APROBADO");
        approval.setDecidedAt(LocalDateTime.now());
        approval.setApprovedByAdminId(currentUser.id());
        belowMinimumAgreementApprovalRepository.save(approval);
        caseAuditService.register(currentUser.id(), caseId, "aprobaciones_acuerdo_bajo_minimo", approval.getId(), "aprobar_acuerdo_bajo_minimo", null, caseAuditService.toJson(CaseAuditService.auditMap("agreedAmount", approval.getProposedAmount(), "minimumCloseAmount", approval.getExpectedMinimumAmount(), "requestedByUserId", approval.getRequestedByUserId(), "reason", approval.getReason())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toInsuranceProcessingResponse(processing);
    }

    @Transactional(readOnly = true)
    public CaseFranchiseResponse getCaseFranchise(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return allowsFranchise(caseEntity) ? caseFranchiseRepository.findByCaseId(caseId).map(this::toCaseFranchiseResponse).orElse(null) : null;
    }

    @Transactional
    public CaseFranchiseResponse upsertCaseFranchise(Long caseId, CaseFranchiseUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        requireFranchiseAllowed(caseEntity);
        validateFranchiseRequest(caseId, request);
        CaseFranchiseEntity entity = caseFranchiseRepository.findByCaseId(caseId).orElseGet(CaseFranchiseEntity::new);
        entity.setCaseId(caseId);
        entity.setFranchiseStatusCode(normalizedOptionalCode(request.franchiseStatusCode()));
        entity.setFranchiseAmount(scale(request.franchiseAmount()));
        entity.setRecoveryTypeCode(normalizedOptionalCode(request.recoveryTypeCode()));
        entity.setFranchiseOpinionCode(normalizedOptionalCode(request.franchiseOpinionCode()));
        entity.setExceedsFranchise(Boolean.TRUE.equals(request.exceedsFranchise()));
        entity.setRecoveryAmount(scale(request.recoveryAmount()));
        entity.setNotes(blankToNull(request.notes()));

        Long relatedCaseId = entity.getRelatedCaseId();
        if (relatedCaseId == null && "CIA_TERCERO".equals(normalizeCode(request.recoveryTypeCode()))) {
            relatedCaseId = franchiseRecoveryService.createRecoveryFromBaseCase(caseId, httpRequest);
        }
        entity.setRelatedCaseId(relatedCaseId);

        entity = caseFranchiseRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_franquicia", entity.getId(), "upsert_franquicia", null, caseAuditService.toJson(CaseAuditService.auditMap("franchiseStatusCode", entity.getFranchiseStatusCode(), "recoveryAmount", entity.getRecoveryAmount())), caseAuditService.toJson(CaseAuditService.auditMap("domain", "seguros")), httpRequest);
        return toCaseFranchiseResponse(entity);
    }

    @Transactional(readOnly = true)
    public CaseCleasResponse getCaseCleas(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireCleasAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return allowsCleasThirdParty(caseEntity) ? caseCleasRepository.findByCaseId(caseId).map(this::toCaseCleasResponse).orElse(null) : null;
    }

    @Transactional
    public CaseCleasResponse upsertCaseCleas(Long caseId, CaseCleasUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireCleasAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        requireCleasThirdPartyAllowed(caseEntity);
        CaseCleasEntity entity = caseCleasRepository.findByCaseId(caseId).orElseGet(CaseCleasEntity::new);
        String finalScopeCode = request.scopeCode() != null ? normalizedOptionalCode(request.scopeCode()) : entity.getScopeCode();
        validateCleasRequest(request, finalScopeCode);
        entity.setCaseId(caseId);
        entity.setScopeCode(finalScopeCode);
        entity.setOpinionCode(normalizedOptionalCode(request.opinionCode()));
        entity.setFranchiseAmount(scale(request.franchiseAmount()));
        entity.setCustomerChargeAmount(scale(request.customerChargeAmount()));
        entity.setCustomerPaymentStatusCode(normalizedOptionalCode(request.customerPaymentStatusCode()));
        entity.setCustomerPaymentDate(request.customerPaymentDate());
        entity.setCompanyFranchisePaymentAmount(scale(request.companyFranchisePaymentAmount()));
        entity.setCompanyFranchisePaymentStatusCode(normalizedOptionalCode(request.companyFranchisePaymentStatusCode()));
        entity.setCompanyFranchisePaymentDate(request.companyFranchisePaymentDate());
        entity = caseCleasRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_cleas", entity.getId(), "upsert_caso_cleas", null, caseAuditService.toJson(Map.of("scopeCode", entity.getScopeCode(), "opinionCode", entity.getOpinionCode())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCaseCleasResponse(entity);
    }

    @Transactional(readOnly = true)
    public CaseThirdPartyResponse getCaseThirdParty(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireThirdPartyAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return allowsCleasThirdParty(caseEntity) ? caseThirdPartyRepository.findByCaseId(caseId).map(entity -> {
            if (insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))) {
                synchronizeThirdPartyAmounts(entity, caseId);
            }
            return toCaseThirdPartyResponse(entity, caseEntity);
        }).orElse(null) : null;
    }

    @Transactional
    public CaseThirdPartyResponse upsertCaseThirdParty(Long caseId, CaseThirdPartyUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireThirdPartyAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        requireCleasThirdPartyAllowed(caseEntity);
        validateThirdPartyRequest(caseEntity, request);
        CaseThirdPartyEntity entity = caseThirdPartyRepository.findByCaseId(caseId).orElseGet(CaseThirdPartyEntity::new);
        entity.setCaseId(caseId);
        entity.setThirdPartyCompanyId(request.thirdPartyCompanyId());
        entity.setClaimReference(blankToNull(request.claimReference()));
        if (request.thirdPartyClaimNumber() != null) entity.setThirdPartyClaimNumber(blankToNull(request.thirdPartyClaimNumber()));
        if (insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))) {
            // Los campos legados se conservan por compatibilidad de persistencia, pero la
            // documentación de Taller sólo se gobierna desde el workflow del caso.
            if (entity.getId() == null) {
                entity.setDocumentationStatusCode(null);
                entity.setDocumentationAccepted(false);
            }
        } else {
            String documentationStatusCode = normalizedOptionalCode(request.documentationStatusCode());
            entity.setDocumentationStatusCode(documentationStatusCode);
            entity.setDocumentationAccepted(Boolean.TRUE.equals(request.documentationAccepted()));
        }
        entity.setPartsProvisionModeCode(normalizedOptionalCode(request.partsProvisionModeCode()));
        if (insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))) {
            synchronizeThirdPartyAmounts(entity, caseId);
        }
        entity = caseThirdPartyRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_terceros", entity.getId(), "upsert_caso_terceros", null,
                caseAuditService.toJson(CaseAuditService.auditMap(
                        "thirdPartyCompanyId", entity.getThirdPartyCompanyId(),
                        "partsProvisionModeCode", entity.getPartsProvisionModeCode(),
                        "amountToBillCompany", entity.getAmountToBillCompany(),
                        "finalPartsTotal", entity.getFinalPartsTotal(),
                        "finalAmountForWorkshop", entity.getFinalAmountForWorkshop())),
                caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCaseThirdPartyResponse(entity, caseEntity);
    }

    @Transactional(readOnly = true)
    public CaseThirdPartyWorkshopResponse getCaseThirdPartyWorkshop(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireThirdPartyWorkshop(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return caseThirdPartyRepository.findByCaseId(caseId).map(this::toCaseThirdPartyWorkshopResponse).orElse(null);
    }

    @Transactional
    public CaseThirdPartyWorkshopResponse upsertCaseThirdPartyWorkshop(Long caseId, CaseThirdPartyWorkshopUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireThirdPartyWorkshop(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        if (request.thirdPartyCompanyId() != null) requireCompany(request.thirdPartyCompanyId());
        if ((request.processorPersonId() != null || request.newProcessor() != null || request.inspectorPersonId() != null || request.newInspector() != null) && request.thirdPartyCompanyId() == null) throw new ConflictException("La compania del tercero es obligatoria para asignar contactos");
        if (request.thirdPartyVehicleId() != null && !vehicleRepository.existsById(request.thirdPartyVehicleId())) throw new ResourceNotFoundException("No existe el vehiculo " + request.thirdPartyVehicleId());
        if (request.driverPersonId() != null && request.thirdPartyVehicleId() == null) throw new ConflictException("El conductor requiere un vehiculo de tercero");
        if (insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity))) {
            lawyerThirdPartyOwnership.validateWorkshopVehicleLink(caseId, request.thirdPartyVehicleId());
        }

        WorkshopContact processor = resolveWorkshopContact(caseId, request.thirdPartyCompanyId(), request.processorPersonId(), request.newProcessor(), "TRAMITADOR");
        WorkshopContact inspector = resolveWorkshopContact(caseId, request.thirdPartyCompanyId(), request.inspectorPersonId(), request.newInspector(), "INSPECTOR");
        Long driverCasePersonId = resolveWorkshopDriver(caseId, request.driverPersonId(), request.thirdPartyVehicleId());
        CaseThirdPartyEntity entity = caseThirdPartyRepository.findByCaseId(caseId).orElseGet(CaseThirdPartyEntity::new);
        if (entity.getId() == null) {
            entity.setDocumentationAccepted(false);
        }
        entity.setCaseId(caseId);
        entity.setThirdPartyCompanyId(request.thirdPartyCompanyId());
        entity.setClaimReference(blankToNull(request.claimReference()));
        if (request.thirdPartyClaimNumber() != null) entity.setThirdPartyClaimNumber(blankToNull(request.thirdPartyClaimNumber()));
        entity.setThirdPartyVehicleId(request.thirdPartyVehicleId());
        entity.setDriverCasePersonId(driverCasePersonId);
        applyWorkshopContact(entity, processor, true);
        applyWorkshopContact(entity, inspector, false);
        entity = caseThirdPartyRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_terceros", entity.getId(), "upsert_caso_terceros_taller", null, caseAuditService.toJson(CaseAuditService.auditMap("thirdPartyCompanyId", entity.getThirdPartyCompanyId(), "thirdPartyVehicleId", entity.getThirdPartyVehicleId(), "driverCasePersonId", entity.getDriverCasePersonId())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCaseThirdPartyWorkshopResponse(entity);
    }

    @Transactional(readOnly = true)
    public LawyerThirdPartyIncidentResponse getLawyerThirdPartyIncident(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLawyerThirdPartyClaim(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return lawyerThirdPartyIncidentRepository.findByCaseId(caseId).map(this::toLawyerThirdPartyIncidentResponse).orElse(null);
    }

    @Transactional
    public LawyerThirdPartyIncidentResponse upsertLawyerThirdPartyIncident(Long caseId, LawyerThirdPartyIncidentUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireLawyerThirdPartyClaim(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        lawyerThirdPartyOwnership.validateIncident(caseId, request.thirdPartyPlate(), request.ownershipPercentage());
        LawyerThirdPartyIncidentEntity entity = lawyerThirdPartyIncidentRepository.findByCaseId(caseId).orElseGet(LawyerThirdPartyIncidentEntity::new);
        entity.setCaseId(caseId); entity.setThirdPartyPlate(blankToNull(request.thirdPartyPlate())); entity.setThirdPartyMake(blankToNull(request.thirdPartyMake())); entity.setThirdPartyModel(blankToNull(request.thirdPartyModel())); entity.setDriverName(blankToNull(request.driverName())); entity.setDriverDni(blankToNull(request.driverDni())); entity.setDriverAddress(blankToNull(request.driverAddress())); entity.setDriverIsOwner(request.driverIsOwner()); entity.setOwnerName(blankToNull(request.ownerName())); entity.setOwnerDni(blankToNull(request.ownerDni())); entity.setOwnerAddress(blankToNull(request.ownerAddress())); entity.setOwnershipPercentage(request.ownershipPercentage());
        entity = lawyerThirdPartyIncidentRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_terceros_abogado_siniestro", entity.getId(), "upsert_siniestro_tercero_abogado", null, caseAuditService.toJson(CaseAuditService.auditMap("thirdPartyPlate", entity.getThirdPartyPlate(), "driverIsOwner", entity.getDriverIsOwner())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLawyerThirdPartyIncidentResponse(entity);
    }

    /**
     * Reglas de montos de la tramitacion de terceros (calculadas en el servidor):
     * - Total final repuestos solo aplica cuando el modo de provision es "Provee Taller".
     * - Final a favor Taller:
     *     Provee Taller con repuestos a reemplazar -> A facturar Cia. - Total final repuestos
     *     caso contrario (sin repuestos u otro modo de provision) -> A facturar Cia.
     * El valor enviado por el cliente para finalAmountForWorkshop se recalcula y se ignora.
     */
    /**
     * Los importes de terceros son proyecciones del presupuesto, pedido de repuestos y acuerdo.
     * Nunca se aceptan desde la pantalla: así se evita facturar con cifras que ya quedaron viejas.
     */
    private void synchronizeThirdPartyAmounts(CaseThirdPartyEntity entity, Long caseId) {
        BudgetEntity budget = budgetRepository.findByCaseId(caseId).orElse(null);
        List<BudgetItemEntity> items = budget == null ? List.of() : budgetItemRepository.findByBudgetIdOrderByVisualOrderAsc(budget.getId());
        Set<Long> replacementItemIds = items.stream().filter(this::isReplacementBudgetItem).map(BudgetItemEntity::getId).collect(Collectors.toSet());
        List<CasePartEntity> canonicalParts = casePartRepository.findByCaseIdOrderByIdAsc(caseId).stream()
                .filter(part -> replacementItemIds.contains(part.getBudgetItemId()))
                .filter(part -> !Boolean.TRUE.equals(part.getNonCanonical()) && !Boolean.TRUE.equals(part.getAccessory()))
                .toList();

        BigDecimal minimumLabor = items.stream().filter(item -> Boolean.TRUE.equals(item.getActive()))
                .map(item -> scale(item.getLaborAmount()) == null ? BigDecimal.ZERO : scale(item.getLaborAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<Long, List<PartSupplierQuoteEntity>> quotesByPart = partSupplierQuoteRepository.findByPartIdIn(canonicalParts.stream().map(CasePartEntity::getId).toList()).stream()
                .collect(Collectors.groupingBy(PartSupplierQuoteEntity::getPartId));
        BigDecimal bestQuotation = canonicalParts.stream()
                .map(part -> quotesByPart.getOrDefault(part.getId(), List.of()).stream()
                        .map(PartSupplierQuoteEntity::getAmount)
                        .filter(amount -> amount != null && amount.signum() >= 0)
                        .min(BigDecimal::compareTo)
                        .orElse(BigDecimal.ZERO))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        // El mínimo de repuestos es exactamente el subtotal de las mejores cotizaciones,
        // nunca el importe editable de una línea de presupuesto.
        BigDecimal minimumParts = bestQuotation;
        BigDecimal finalParts = casePartRepository.findByCaseIdOrderByIdAsc(caseId).stream()
                .filter(part -> !"DEVOLVER".equals(normalizeCode(part.getStatusCode())))
                .map(part -> scale(part.getFinalPrice()) == null ? BigDecimal.ZERO : scale(part.getFinalPrice()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal agreed = insuranceProcessingRepository.findByCaseId(caseId).map(InsuranceProcessingEntity::getAgreedAmount).map(this::scale).orElse(null);
        BigDecimal amountToBill = agreed != null ? agreed : budget == null ? null : scale(budget.getTotalQuoted());

        entity.setMinimumLaborAmount(scale(minimumLabor));
        entity.setMinimumPartsAmount(scale(minimumParts));
        entity.setBestQuotationSubtotal(scale(bestQuotation));
        entity.setFinalPartsTotal("TALLER".equals(normalizeCode(entity.getPartsProvisionModeCode())) ? scale(finalParts) : null);
        entity.setAmountToBillCompany(amountToBill);
        boolean workshopProvidesParts = "TALLER".equals(normalizeCode(entity.getPartsProvisionModeCode()));
        if (!workshopProvidesParts || amountToBill == null || !hasBudgetReplacementParts(caseId)) {
            if (!workshopProvidesParts) {
                entity.setFinalPartsTotal(null);
            }
            entity.setFinalAmountForWorkshop(amountToBill);
            return;
        }
        BigDecimal workshopFinalParts = entity.getFinalPartsTotal() == null ? BigDecimal.ZERO : entity.getFinalPartsTotal();
        entity.setFinalAmountForWorkshop(scale(amountToBill.subtract(workshopFinalParts)));
    }

    private boolean hasBudgetReplacementParts(Long caseId) {
        BudgetEntity budget = budgetRepository.findByCaseId(caseId).orElse(null);
        if (budget == null) {
            return false;
        }
        return budgetItemRepository.findByBudgetIdOrderByVisualOrderAsc(budget.getId()).stream()
                .anyMatch(this::isReplacementBudgetItem);
    }

    private boolean isReplacementBudgetItem(BudgetItemEntity item) {
        return casePartsInclusionPolicy.isReplacementBudgetItem(item);
    }

    @Transactional(readOnly = true)
    public CaseLegalResponse getCaseLegal(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        return caseLegalRepository.findByCaseId(caseId).map(this::toCaseLegalResponse).orElse(null);
    }

    @Transactional
    public CaseLegalResponse upsertCaseLegal(Long caseId, CaseLegalUpsertRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity entity = caseLegalRepository.findByCaseId(caseId).orElseGet(CaseLegalEntity::new);
        validateCaseLegalRequest(request);
        entity.setCaseId(caseId);
        entity.setProcessorCode(normalizedOptionalCode(request.processorCode()));
        entity.setClaimantCode(normalizedOptionalCode(request.claimantCode()));
        entity.setInstanceCode(normalizedOptionalCode(request.instanceCode()));
        entity.setEntryDate(request.entryDate());
        if ("JUDICIAL".equals(normalizeCode(request.instanceCode()))) {
            entity.setCuij(blankToNull(request.cuij()));
            entity.setCourt(blankToNull(request.court()));
            entity.setCaseNumber(blankToNull(request.caseNumber()));
        }
        entity.setCounterpartLawyer(blankToNull(request.counterpartLawyer()));
        entity.setCounterpartPhone(blankToNull(request.counterpartPhone()));
        entity.setCounterpartEmail(blankToNull(request.counterpartEmail()));
        // A partial update without an explicit decision must preserve the legal and
        // repair-workflow state already chosen by the user.
        if (request.repairsVehicle() != null) {
            entity.setRepairsVehicle(request.repairsVehicle());
        } else if (entity.getId() == null) {
            entity.setRepairsVehicle(true);
        }
        String closureCode = normalizedOptionalCode(request.closedByCode());
        entity.setClosedByCode(closureCode);
        // PENDIENTE is a temporary state: it must not erase the last recorded settlement.
        if (!"PENDIENTE".equals(closureCode)) {
            entity.setLegalCloseDate(request.legalCloseDate());
            entity.setTotalProceedsAmount(scale(request.totalProceedsAmount()));
        }
        if (request.observations() != null) entity.setObservations(blankToNull(request.observations()));
        if (request.closingNotes() != null) entity.setClosingNotes(blankToNull(request.closingNotes()));
        entity = caseLegalRepository.save(entity);
        if (request.repairsVehicle() != null && insuranceRepairCasePolicy.isThirdPartyClaim(caseTypeCode(caseEntity))) {
            // Reclamo de terceros: "Repara vehiculo = NO" anula la gestion de reparacion.
            // Solo aplica con decision explicita (null = no cambia nada).
            syncThirdPartyRepairSuppression(caseId, !Boolean.TRUE.equals(request.repairsVehicle()));
        }
        caseAuditService.register(currentUser.id(), caseId, "caso_legal", entity.getId(), "upsert_caso_legal", null, caseAuditService.toJson(CaseAuditService.auditMap("processorCode", entity.getProcessorCode(), "claimantCode", entity.getClaimantCode())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toCaseLegalResponse(entity);
    }

    @Transactional
    public CaseLegalResponse updateCaseLegalNotes(Long caseId, CaseLegalNotesUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCaseForUpdate(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        if (request.observations() == null && request.closingNotes() == null) {
            throw new ConflictException("Indicá las anotaciones que querés actualizar");
        }
        CaseLegalEntity entity = ensureCaseLegal(caseId);
        if (request.observations() != null) entity.setObservations(blankToNull(request.observations()));
        if (request.closingNotes() != null) entity.setClosingNotes(blankToNull(request.closingNotes()));
        entity = caseLegalRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_legal", entity.getId(), "actualizar_anotaciones_legal",
                null, null, caseAuditService.toJson(Map.of("domain", "seguros",
                        "observationsUpdated", request.observations() != null, "closingNotesUpdated", request.closingNotes() != null)), httpRequest);
        return toCaseLegalResponse(entity);
    }

    @Transactional(readOnly = true)
    public List<LegalNewsResponse> listCaseLegalNews(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        CaseLegalEntity caseLegal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        return legalNewsRepository.findByCaseLegalIdOrderByNewsDateDesc(caseLegal.getId()).stream().map(this::toLegalNewsResponse).toList();
    }

    @Transactional
    public LegalNewsResponse createCaseLegalNews(Long caseId, LegalNewsCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity caseLegal = ensureCaseLegal(caseId);
        validateLegalNews(request.newsDate(), request.detail());
        LegalNewsEntity entity = new LegalNewsEntity();
        entity.setCaseLegalId(caseLegal.getId());
        entity.setNewsDate(request.newsDate());
        entity.setDetail(request.detail().trim());
        entity.setNotifyCustomer(Boolean.TRUE.equals(request.notifyCustomer()));
        entity.setNotifiedAt(Boolean.TRUE.equals(request.notifyCustomer()) ? LocalDateTime.now() : null);
        entity = legalNewsRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_novedades", entity.getId(), "crear_legal_novedad", null, caseAuditService.toJson(Map.of("newsDate", entity.getNewsDate())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalNewsResponse(entity);
    }

    @Transactional
    public LegalNewsResponse updateCaseLegalNews(Long caseId, Long newsId, LegalNewsUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalNewsEntity entity = legalNewsRepository.findById(newsId).filter(news -> news.getCaseLegalId().equals(legal.getId())).orElseThrow(() -> new ResourceNotFoundException("No existe novedad legal para el caso"));
        validateLegalNews(request.newsDate(), request.detail());
        entity.setNewsDate(request.newsDate());
        entity.setDetail(request.detail().trim());
        entity.setNotifyCustomer(Boolean.TRUE.equals(request.notifyCustomer()));
        entity.setNotifiedAt(Boolean.TRUE.equals(request.notifyCustomer()) ? LocalDateTime.now() : null);
        entity = legalNewsRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_novedades", entity.getId(), "actualizar_legal_novedad", null, caseAuditService.toJson(CaseAuditService.auditMap("newsDate", entity.getNewsDate(), "notifyCustomer", entity.getNotifyCustomer())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalNewsResponse(entity);
    }

    @Transactional
    public void deleteCaseLegalNews(Long caseId, Long newsId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalNewsEntity entity = legalNewsRepository.findById(newsId).filter(news -> news.getCaseLegalId().equals(legal.getId())).orElseThrow(() -> new ResourceNotFoundException("No existe novedad legal para el caso"));
        legalNewsRepository.delete(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_novedades", newsId, "eliminar_legal_novedad", null, null, caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
    }

    @Transactional(readOnly = true)
    public List<LegalLesionadoResponse> listCaseLegalLesionados(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        CaseLegalEntity caseLegal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        return legalLesionadoRepository.findByCaseLegalIdOrderByIdAsc(caseLegal.getId()).stream().map(this::toLegalLesionadoResponse).toList();
    }

    @Transactional
    public LegalLesionadoResponse createCaseLegalLesionado(Long caseId, LegalLesionadoCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity caseLegal = ensureCaseLegal(caseId);
        LegalLesionadoEntity entity = new LegalLesionadoEntity();
        entity.setCaseLegalId(caseLegal.getId());
        applyLesionadoRequest(entity, request, caseId);
        entity = legalLesionadoRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_legal_lesionados", entity.getId(), "crear_legal_lesionado", null,
                caseAuditService.toJson(lesionadoAuditSnapshot(entity)),
                caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalLesionadoResponse(entity);
    }

    @Transactional
    public LegalLesionadoResponse updateCaseLegalLesionado(Long caseId, Long lesionadoId, LegalLesionadoCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity caseLegal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalLesionadoEntity entity = requireLesionado(caseLegal.getId(), lesionadoId);
        Map<String, Object> before = lesionadoAuditSnapshot(entity);
        applyLesionadoRequest(entity, request, caseId);
        entity = legalLesionadoRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "caso_legal_lesionados", entity.getId(), "actualizar_legal_lesionado",
                caseAuditService.toJson(before), caseAuditService.toJson(lesionadoAuditSnapshot(entity)),
                caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalLesionadoResponse(entity);
    }

    @Transactional
    public void deleteCaseLegalLesionado(Long caseId, Long lesionadoId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity caseLegal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalLesionadoEntity entity = requireLesionado(caseLegal.getId(), lesionadoId);
        caseAuditService.register(currentUser.id(), caseId, "caso_legal_lesionados", entity.getId(), "eliminar_legal_lesionado",
                caseAuditService.toJson(lesionadoAuditSnapshot(entity)), null,
                caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        legalLesionadoRepository.delete(entity);
    }

    /** Validaciones y aplicacion compartidas entre alta y edicion de lesionados. */
    private void applyLesionadoRequest(LegalLesionadoEntity entity, LegalLesionadoCreateRequest request, Long caseId) {
        if (request.personId() == null && isBlank(request.fullName()) && isBlank(request.firstName()) && isBlank(request.lastName())) {
            throw new ConflictException("Indique los datos del lesionado o seleccione cliente/titular registral");
        }
        String lesionadoEsCode = normalizedOptionalCode(request.lesionadoEsCode());
        if (lesionadoEsCode != null && !lesionadoEsTypeRepository.existsByCodeAndActiveTrue(lesionadoEsCode)) {
            throw new ConflictException("lesionadoEsCode no permitido: " + request.lesionadoEsCode());
        }
        if (request.personId() != null && !personRepository.existsById(request.personId())) {
            throw new ResourceNotFoundException("No existe la persona " + request.personId());
        }
        if ("CLIENTE".equals(lesionadoEsCode) || "TITULAR_REGISTRAL".equals(lesionadoEsCode)) {
            if (request.personId() == null) {
                throw new ConflictException("Cliente y titular registral requieren una persona vinculada al caso");
            }
            String requiredRole = "CLIENTE".equals(lesionadoEsCode) ? "CLIENTE" : "TITULAR";
            boolean linkedWithRequiredRole = casePersonRepository.existsByCaseIdAndPersonIdAndCaseRoleCode(caseId, request.personId(), requiredRole);
            if (!linkedWithRequiredRole) {
                throw new ConflictException("La persona seleccionada no tiene el rol " + requiredRole + " en el caso");
            }
        }
        entity.setLesionadoEsCode(lesionadoEsCode);
        entity.setPersonId(request.personId());
        entity.setFullName(blankToNull(request.fullName()));
        entity.setDocumentNumber(blankToNull(request.documentNumber()));
        entity.setProvesIncome(request.provesIncome());
        entity.setLastName(blankToNull(request.lastName()));
        entity.setFirstName(blankToNull(request.firstName()));
        entity.setBirthDate(request.birthDate());
        entity.setAddress(blankToNull(request.address()));
        entity.setCivilStatusCode(blankToNull(request.civilStatusCode()));
        entity.setPhone(blankToNull(request.phone()));
        entity.setEmail(blankToNull(request.email()));
        entity.setProfession(blankToNull(request.profession()));
        entity.setNotes(blankToNull(request.notes()));
    }

    private LegalLesionadoEntity requireLesionado(Long caseLegalId, Long lesionadoId) {
        LegalLesionadoEntity entity = legalLesionadoRepository.findById(lesionadoId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe el lesionado " + lesionadoId));
        if (!entity.getCaseLegalId().equals(caseLegalId)) {
            throw new ResourceNotFoundException("El lesionado " + lesionadoId + " no pertenece a este expediente");
        }
        return entity;
    }

    /** Child legal records can be the first persisted legal datum in a lawyer-managed case. */
    private CaseLegalEntity ensureCaseLegal(Long caseId) {
        return caseLegalRepository.findByCaseId(caseId).orElseGet(() -> {
            CaseLegalEntity created = new CaseLegalEntity();
            created.setCaseId(caseId);
            created.setRepairsVehicle(true);
            return caseLegalRepository.save(created);
        });
    }

    private Map<String, Object> lesionadoAuditSnapshot(LegalLesionadoEntity entity) {
        return CaseAuditService.auditMap(
                "lesionadoEsCode", entity.getLesionadoEsCode(),
                "personId", entity.getPersonId(),
                "fullName", entity.getFullName(),
                "documentNumber", entity.getDocumentNumber(),
                "provesIncome", entity.getProvesIncome(),
                "lastName", entity.getLastName(),
                "firstName", entity.getFirstName(),
                "birthDate", entity.getBirthDate(),
                "address", entity.getAddress(),
                "civilStatusCode", entity.getCivilStatusCode(),
                "phone", entity.getPhone(),
                "email", entity.getEmail(),
                "profession", entity.getProfession(),
                "notes", entity.getNotes());
    }

    private LegalLesionadoResponse toLegalLesionadoResponse(LegalLesionadoEntity e) {
        return new LegalLesionadoResponse(e.getId(), e.getCaseLegalId(), e.getLesionadoEsCode(), e.getPersonId(), e.getFullName(), e.getDocumentNumber(), e.getProvesIncome(), e.getLastName(), e.getFirstName(), e.getBirthDate(), e.getAddress(), e.getCivilStatusCode(), e.getPhone(), e.getEmail(), e.getProfession(), e.getNotes());
    }

    @Transactional(readOnly = true)
    public List<LegalExpenseResponse> listCaseLegalExpenses(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        CaseLegalEntity caseLegal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        return legalExpenseRepository.findByCaseLegalIdAndActiveTrueOrderByExpenseDateDesc(caseLegal.getId()).stream().map(this::toLegalExpenseResponse).toList();
    }

    @Transactional
    public LegalExpenseResponse createCaseLegalExpense(Long caseId, LegalExpenseCreateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity caseLegal = ensureCaseLegal(caseId);
        validateLegalExpense(caseEntity, request.concept(), request.amount(), request.expenseDate(), request.paidByCode());
        LegalExpenseEntity entity = new LegalExpenseEntity();
        entity.setCaseLegalId(caseLegal.getId());
        entity.setConcept(request.concept().trim());
        entity.setAmount(scale(request.amount()));
        entity.setExpenseDate(request.expenseDate());
        entity.setPaidByCode(normalizedOptionalCode(request.paidByCode()));
        entity.setFinancialMovementId(null);
        entity.setSumsToWorkshop(false);
        entity.setActive(true);
        entity = legalExpenseRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_gastos", entity.getId(), "crear_legal_gasto", null, caseAuditService.toJson(CaseAuditService.auditMap("concept", entity.getConcept(), "amount", entity.getAmount(), "sumaTaller", entity.getSumsToWorkshop())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalExpenseResponse(entity);
    }

    @Transactional
    public LegalExpenseResponse updateCaseLegalExpense(Long caseId, Long expenseId, LegalExpenseUpdateRequest request, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalExpenseEntity entity = legalExpenseRepository.findById(expenseId).filter(expense -> expense.getCaseLegalId().equals(legal.getId()) && Boolean.TRUE.equals(expense.getActive())).orElseThrow(() -> new ResourceNotFoundException("No existe gasto legal para el caso"));
        validateLegalExpense(caseEntity, request.concept(), request.amount(), request.expenseDate(), request.paidByCode());
        entity.setConcept(request.concept().trim()); entity.setAmount(scale(request.amount())); entity.setExpenseDate(request.expenseDate()); entity.setPaidByCode(normalizedOptionalCode(request.paidByCode()));
        entity = legalExpenseRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_gastos", entity.getId(), "actualizar_legal_gasto", null, caseAuditService.toJson(CaseAuditService.auditMap("concept", entity.getConcept(), "amount", entity.getAmount())), caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
        return toLegalExpenseResponse(entity);
    }

    @Transactional
    public void deleteCaseLegalExpense(Long caseId, Long expenseId, HttpServletRequest httpRequest) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.crear");
        CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        LegalExpenseEntity entity = legalExpenseRepository.findById(expenseId).filter(expense -> expense.getCaseLegalId().equals(legal.getId()) && Boolean.TRUE.equals(expense.getActive())).orElseThrow(() -> new ResourceNotFoundException("No existe gasto legal para el caso"));
        entity.setActive(false); legalExpenseRepository.save(entity);
        caseAuditService.register(currentUser.id(), caseId, "legal_gastos", entity.getId(), "eliminar_legal_gasto", null, null, caseAuditService.toJson(Map.of("domain", "seguros")), httpRequest);
    }

    @Transactional
    public void refreshThirdPartyWorkshopAmounts(Long caseId) {
        CaseEntity caseEntity = caseRepository.findById(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe el caso " + caseId));
        if (!insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))) return;
        caseThirdPartyRepository.findByCaseId(caseId).ifPresent(entity -> { synchronizeThirdPartyAmounts(entity, caseId); caseThirdPartyRepository.save(entity); });
    }

    /** Exportación exclusiva del expediente legal; no mezcla documentación ni finanzas operativas. */
    @Transactional(readOnly = true)
    public byte[] exportCaseLegalExpenses(Long caseId) {
        AuthenticatedUser currentUser = currentUserService.requireCurrentUser();
        CaseEntity caseEntity = requireCase(caseId);
        requireLegalAllowed(caseEntity);
        accessControlService.requireCaseAccess(currentUser, caseEntity, "seguro.ver");
        CaseLegalEntity legal = caseLegalRepository.findByCaseId(caseId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe caso_legal para el caso " + caseId));
        List<LegalExpenseEntity> expenses = legalExpenseRepository.findByCaseLegalIdAndActiveTrueOrderByExpenseDateDesc(legal.getId());
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            var sheet = workbook.createSheet("Erogaciones legales");
            String[] headers = {"Concepto", "Monto", "Fecha", "Abonó"};
            Row header = sheet.createRow(0);
            for (int column = 0; column < headers.length; column++) header.createCell(column).setCellValue(headers[column]);
            CellStyle amountStyle = workbook.createCellStyle();
            amountStyle.setDataFormat(workbook.createDataFormat().getFormat("#,##0.00"));
            BigDecimal total = BigDecimal.ZERO;
            for (int index = 0; index < expenses.size(); index++) {
                LegalExpenseEntity expense = expenses.get(index);
                Row row = sheet.createRow(index + 1);
                row.createCell(0).setCellValue(expense.getConcept());
                row.createCell(1).setCellValue(expense.getAmount().doubleValue());
                row.getCell(1).setCellStyle(amountStyle);
                row.createCell(2).setCellValue(expense.getExpenseDate().toString());
                row.createCell(3).setCellValue(expense.getPaidByCode() == null ? "" : expense.getPaidByCode());
                total = total.add(expense.getAmount());
            }
            Row totalRow = sheet.createRow(expenses.size() + 2);
            totalRow.createCell(0).setCellValue("Total de erogaciones");
            totalRow.createCell(1).setCellValue(total.doubleValue());
            totalRow.getCell(1).setCellStyle(amountStyle);
            for (int column = 0; column < headers.length; column++) sheet.autoSizeColumn(column);
            workbook.write(output);
            return output.toByteArray();
        } catch (java.io.IOException error) {
            throw new IllegalStateException("No se pudo generar la planilla de erogaciones", error);
        }
    }

    private void validateCleasRequest(CaseCleasUpsertRequest request, String finalScopeCode) {
        if (request.scopeCode() != null && !cleasScopeRepository.existsByCodeAndActiveTrue(normalizeCode(request.scopeCode()))) throw new ConflictException("scopeCode no permitido: " + request.scopeCode());
        if (request.opinionCode() != null && !cleasOpinionRepository.existsByCodeAndActiveTrue(normalizeCode(request.opinionCode()))) throw new ConflictException("opinionCode no permitido: " + request.opinionCode());
        if ("CULPA_COMPARTIDA".equals(normalizeCode(request.opinionCode())) && !"DANIO_TOTAL".equals(finalScopeCode)) throw new ConflictException("CULPA_COMPARTIDA solo aplica a CLEAS sobre DANIO_TOTAL");
        if (request.customerPaymentStatusCode() != null && !paymentStatusRepository.existsByCodeAndActiveTrue(normalizeCode(request.customerPaymentStatusCode()))) throw new ConflictException("customerPaymentStatusCode no permitido: " + request.customerPaymentStatusCode());
        if (request.companyFranchisePaymentStatusCode() != null && !paymentStatusRepository.existsByCodeAndActiveTrue(normalizeCode(request.companyFranchisePaymentStatusCode()))) throw new ConflictException("companyFranchisePaymentStatusCode no permitido: " + request.companyFranchisePaymentStatusCode());
    }

    private void validateThirdPartyRequest(CaseEntity caseEntity, CaseThirdPartyUpsertRequest request) {
        if (request.thirdPartyCompanyId() != null && !companyRepository.existsById(request.thirdPartyCompanyId())) throw new ResourceNotFoundException("No existe la compania tercero " + request.thirdPartyCompanyId());
        if (!insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))
                && normalizedOptionalCode(request.documentationStatusCode()) != null
                && !thirdPartyDocumentationStatusRepository.existsByCodeAndActiveTrue(normalizeCode(request.documentationStatusCode()))) {
            throw new ConflictException("documentationStatusCode no permitido: " + request.documentationStatusCode());
        }
        if (normalizedOptionalCode(request.partsProvisionModeCode()) != null && !partsProvisionModeRepository.existsByCodeAndActiveTrue(normalizeCode(request.partsProvisionModeCode()))) throw new ConflictException("partsProvisionModeCode no permitido: " + request.partsProvisionModeCode());
        if (insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity))
                && normalizedOptionalCode(request.partsProvisionModeCode()) != null
                && !Set.of("COMPANIA", "TALLER", "CLIENTE").contains(normalizeCode(request.partsProvisionModeCode()))) {
            throw new ConflictException("partsProvisionModeCode no permitido para RECLAMO_TERCEROS: " + request.partsProvisionModeCode());
        }
    }

    /**
     * RECLAMO_TERCEROS: sincroniza el flag "no repara" de la tramitacion con la decision
     * "Repara vehiculo" de la solapa del abogado. Ese mismo flag define el estado visible
     * NO_DEBE_REPARARSE (CaseVisibleStateResolver) y lo respeta el readiness de la solapa.
     * Idempotente: no re-escribe cuando ya esta en el estado pedido.
     */
    private void syncThirdPartyRepairSuppression(Long caseId, boolean suppressRepair) {
        InsuranceProcessingEntity processing = insuranceProcessingRepository.findByCaseId(caseId).orElse(null);
        if (processing == null) {
            if (!suppressRepair) {
                return;
            }
            processing = new InsuranceProcessingEntity();
            processing.setCaseId(caseId);
        } else if (Boolean.TRUE.equals(processing.getNoRepair()) == suppressRepair) {
            return;
        }
        processing.setNoRepair(suppressRepair);
        insuranceProcessingRepository.save(processing);
    }

    /**
     * Aviso al administrador: el monto acordado con la Cia. quedo por debajo del minimo de cierre
     * y un operador solicito su aprobacion. Aplica a todos los tramites ante compania
     * (todo riesgo, granizo, CLEAS y terceros comparten el PATCH de tramitacion).
     */
    private void notifyAdminsOfBelowMinimumAgreement(CaseEntity caseEntity, InsuranceProcessingEntity processing, BigDecimal minimumCloseAmount, String reason) {
        BigDecimal agreedAmount = processing.getAgreedAmount();
        if (agreedAmount == null || minimumCloseAmount == null) {
            return;
        }
        BigDecimal difference = minimumCloseAmount.subtract(agreedAmount);
        if (difference.signum() <= 0) {
            return;
        }
        List<Long> adminUserIds = userRoleRepository.findActiveGlobalUserIdsByRoleCode(ADMIN_ROLE_CODE);
        for (Long adminUserId : adminUserIds) {
            NotificationEntity notification = new NotificationEntity();
            notification.setUserId(adminUserId);
            notification.setCaseId(caseEntity.getId());
            notification.setTypeCode("MONTO_BAJO_MINIMO");
            notification.setTitle("Monto acordado por debajo del minimo");
            notification.setMessage("Caso " + caseEntity.getFolderCode() + ": monto acordado " + agreedAmount.toPlainString()
                    + ", inferior al minimo de cierre " + minimumCloseAmount.toPlainString()
                    + " (diferencia: " + difference.toPlainString() + "). Motivo: " + reason);
            notification.setEntityType("caso_tramitacion_seguro");
            notification.setEntityId(processing.getId());
            notificationRepository.save(notification);
        }
    }

    private void validateFranchiseRequest(Long caseId, CaseFranchiseUpsertRequest request) {
        if (request.franchiseStatusCode() != null && !franchiseStatusRepository.existsByCodeAndActiveTrue(normalizeCode(request.franchiseStatusCode()))) throw new ConflictException("franchiseStatusCode no permitido: " + request.franchiseStatusCode());
        if (request.recoveryTypeCode() != null && !franchiseRecoveryTypeRepository.existsByCodeAndActiveTrue(normalizeCode(request.recoveryTypeCode()))) throw new ConflictException("recoveryTypeCode no permitido: " + request.recoveryTypeCode());
        if (request.franchiseOpinionCode() != null && !franchiseOpinionRepository.existsByCodeAndActiveTrue(normalizeCode(request.franchiseOpinionCode()))) throw new ConflictException("franchiseOpinionCode no permitido: " + request.franchiseOpinionCode());
        if (request.relatedCaseId() != null && caseRepository.findById(request.relatedCaseId()).isEmpty()) throw new ResourceNotFoundException("No existe el caso asociado " + request.relatedCaseId());
        if (request.relatedCaseId() != null && request.relatedCaseId().equals(caseId)) throw new ConflictException("relatedCaseId no puede ser el mismo caso");
    }

    private Long resolveCasePersonId(Long caseId, Long companyId, Long personId, String roleCode) {
        if (personId == null) return null;
        var person = personRepository.findById(personId)
                .orElseThrow(() -> new ResourceNotFoundException("No existe la persona " + personId));
        if (!Boolean.TRUE.equals(person.getActivo())
                || !companyContactRepository.existsByCompanyIdAndPersonIdAndContactRoleCode(companyId, personId, roleCode)) {
            throw new ConflictException("La persona seleccionada no es un contacto activo " + roleCode + " de la compania indicada");
        }
        CasePersonEntity entity = casePersonRepository.findByCaseIdAndPersonId(caseId, personId).orElse(null);
        if (entity != null) {
            entity.setCaseRoleCode(roleCode);
            return entity.getId();
        }
        CasePersonEntity link = new CasePersonEntity();
        link.setCaseId(caseId);
        link.setPersonId(personId);
        link.setCaseRoleCode(roleCode);
        link.setPrincipal(false);
        link = casePersonRepository.save(link);
        return link.getId();
    }

    private WorkshopContact resolveWorkshopContact(Long caseId, Long companyId, Long personId, ThirdPartyWorkshopContactRequest newContact, String roleCode) {
        if (personId != null && newContact != null) throw new ConflictException("Seleccioná un " + roleCode + " existente o ingresá uno nuevo, no ambos");
        if (personId == null && newContact == null) return null;
        PersonEntity person;
        if (newContact != null) {
            person = findMatchingWorkshopContact(companyId, roleCode, newContact).orElseGet(() -> {
                PersonEntity created = new PersonEntity();
                String lastName = blankToNull(newContact.lastName());
                created.setTipoPersona("fisica");
                created.setNombre(newContact.name().trim());
                created.setApellido(lastName);
                created.setNombreMostrar(String.join(" ", created.getNombre(), lastName == null ? "" : lastName).trim());
                created.setEmailPrincipal(blankToNull(newContact.email()));
                created.setTelefonoPrincipal(blankToNull(newContact.phone()));
                created.setActivo(true);
                PersonEntity saved = personRepository.save(created);
                InsuranceCompanyContactEntity companyContact = new InsuranceCompanyContactEntity();
                companyContact.setCompanyId(companyId);
                companyContact.setPersonId(saved.getId());
                companyContact.setContactRoleCode(roleCode);
                companyContactRepository.save(companyContact);
                return saved;
            });
        } else {
            person = personRepository.findById(personId).orElseThrow(() -> new ResourceNotFoundException("No existe la persona " + personId));
            if (!Boolean.TRUE.equals(person.getActivo()) || !companyContactRepository.existsByCompanyIdAndPersonIdAndContactRoleCode(companyId, personId, roleCode)) throw new ConflictException("La persona seleccionada no es un contacto activo " + roleCode + " de la compania indicada");
        }
        PersonEntity resolvedPerson = person;
        CasePersonEntity link = casePersonRepository.findFirstByCaseIdAndPersonIdAndCaseRoleCodeAndVehicleId(caseId, resolvedPerson.getId(), roleCode, null).orElseGet(() -> {
            CasePersonEntity created = new CasePersonEntity();
            created.setCaseId(caseId);
            created.setPersonId(resolvedPerson.getId());
            created.setCaseRoleCode(roleCode);
            created.setPrincipal(false);
            return casePersonRepository.save(created);
        });
        return new WorkshopContact(link.getId(), person.getId(), person.getNombreMostrar(), person.getEmailPrincipal(), person.getTelefonoPrincipal());
    }

    private java.util.Optional<PersonEntity> findMatchingWorkshopContact(Long companyId, String roleCode, ThirdPartyWorkshopContactRequest contact) {
        String name = contact.name().trim();
        String lastName = blankToNull(contact.lastName());
        String email = blankToNull(contact.email());
        String phone = blankToNull(contact.phone());
        return companyContactRepository.findByCompanyIdOrderByIdAsc(companyId).stream()
                .filter(existing -> roleCode.equals(existing.getContactRoleCode()))
                .map(existing -> personRepository.findById(existing.getPersonId()).orElse(null))
                .filter(java.util.Objects::nonNull)
                .filter(existing -> name.equalsIgnoreCase(existing.getNombre())
                        && java.util.Objects.equals(normalizeNullable(lastName), normalizeNullable(existing.getApellido()))
                        && java.util.Objects.equals(normalizeNullable(email), normalizeNullable(existing.getEmailPrincipal()))
                        && java.util.Objects.equals(normalizeNullable(phone), normalizeNullable(existing.getTelefonoPrincipal())))
                .findFirst();
    }

    private String normalizeNullable(String value) { return value == null ? null : value.trim().toLowerCase(); }

    private Long resolveWorkshopDriver(Long caseId, Long driverPersonId, Long vehicleId) {
        if (driverPersonId == null) return null;
        personRepository.findById(driverPersonId).orElseThrow(() -> new ResourceNotFoundException("No existe la persona " + driverPersonId));
        return casePersonRepository.findFirstByCaseIdAndPersonIdAndCaseRoleCodeAndVehicleId(caseId, driverPersonId, "CONDUCTOR", vehicleId).map(CasePersonEntity::getId).orElseGet(() -> {
            CasePersonEntity link = new CasePersonEntity();
            link.setCaseId(caseId);
            link.setPersonId(driverPersonId);
            link.setCaseRoleCode("CONDUCTOR");
            link.setVehicleId(vehicleId);
            link.setPrincipal(false);
            return casePersonRepository.save(link).getId();
        });
    }

    private void applyWorkshopContact(CaseThirdPartyEntity entity, WorkshopContact contact, boolean processor) {
        if (processor) {
            entity.setProcessorCasePersonId(contact == null ? null : contact.casePersonId());
            entity.setProcessorNameSnapshot(contact == null ? null : contact.name());
            entity.setProcessorEmailSnapshot(contact == null ? null : contact.email());
            entity.setProcessorPhoneSnapshot(contact == null ? null : contact.phone());
        } else {
            entity.setInspectorCasePersonId(contact == null ? null : contact.casePersonId());
            entity.setInspectorNameSnapshot(contact == null ? null : contact.name());
            entity.setInspectorEmailSnapshot(contact == null ? null : contact.email());
            entity.setInspectorPhoneSnapshot(contact == null ? null : contact.phone());
        }
    }

    private void requireThirdPartyWorkshop(CaseEntity caseEntity) {
        if (!insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity)) && !insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity)) && !"RECUPERO_FRANQUICIA".equals(caseTypeCode(caseEntity))) throw new ConflictException("Estos datos solo aplican a Reclamo de terceros o Recupero de franquicia");
    }
    private void requireLawyerThirdPartyClaim(CaseEntity caseEntity) { if (!insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity))) throw new ConflictException("Los datos del siniestro del tercero solo aplican a reclamos de terceros por abogado"); }

    private record WorkshopContact(Long casePersonId, Long personId, String name, String email, String phone) { }

    private InsuranceCompanyEntity requireCompany(Long companyId) { return companyRepository.findById(companyId).orElseThrow(() -> new ResourceNotFoundException("No existe la compania " + companyId)); }
    private CaseEntity requireCase(Long caseId) { return caseRepository.findById(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe el caso " + caseId)); }
    private CaseEntity requireCaseForUpdate(Long caseId) { return caseRepository.findByIdForUpdate(caseId).orElseThrow(() -> new ResourceNotFoundException("No existe el caso " + caseId)); }
    private boolean allowsFranchise(CaseEntity caseEntity) { return insuranceRepairCasePolicy.allowsFranchise(caseTypeCode(caseEntity)); }
    private boolean allowsCleasThirdParty(CaseEntity caseEntity) { return insuranceRepairCasePolicy.allowsCleasThirdParty(caseTypeCode(caseEntity)); }
    private void requireFranchiseAllowed(CaseEntity caseEntity) { if (!allowsFranchise(caseEntity)) throw new ConflictException("Franquicia no aplica a casos GRANIZO"); }
    private void requireCleasThirdPartyAllowed(CaseEntity caseEntity) { if (!allowsCleasThirdParty(caseEntity)) throw new ConflictException("CLEAS y terceros no aplican a casos GRANIZO"); }
    private void requireInsuranceAllowed(CaseEntity caseEntity) { if (!insuranceRepairCasePolicy.isInsuranceCase(caseTypeCode(caseEntity))) throw new ConflictException("Seguro no aplica a este tipo de tramite"); }
    private void requireCleasAllowed(CaseEntity caseEntity) { if (!insuranceRepairCasePolicy.isCleasCase(caseTypeCode(caseEntity))) throw new ConflictException("CLEAS solo aplica a casos CLEAS"); }
    private void requireThirdPartyAllowed(CaseEntity caseEntity) { if (!insuranceRepairCasePolicy.allowsCleasThirdParty(caseTypeCode(caseEntity))) throw new ConflictException("Datos de terceros no aplican a este tipo de tramite"); }
    private void requireLegalAllowed(CaseEntity caseEntity) { if (!insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity)) && !("RECUPERO_FRANQUICIA".equals(caseTypeCode(caseEntity)) && franchiseRecoveryService.isManagedByLawyer(caseEntity.getId()))) throw new ConflictException("Gestion legal solo aplica a reclamos de terceros por abogado o recuperos gestionados por abogado"); }
    private String caseTypeCode(CaseEntity caseEntity) { return caseTypeRepository.findById(caseEntity.getCaseTypeId()).map(CaseTypeEntity::getCode).orElse(""); }
    private InsuranceCompanyResponse toCompanyResponse(InsuranceCompanyEntity e) { return new InsuranceCompanyResponse(e.getId(), e.getPublicId(), e.getCode(), e.getName(), e.getTaxId(), e.getRequiresRepairPhotos(), e.getExpectedPaymentDays(), e.getActive()); }
    private InsuranceCompanyContactResponse toCompanyContactResponse(InsuranceCompanyContactEntity e) {
        String personName = e.getPersonId() != null
                ? personRepository.findById(e.getPersonId()).map(p -> p.getNombreMostrar()).orElse(null)
                : null;
        return new InsuranceCompanyContactResponse(e.getId(), e.getCompanyId(), e.getPersonId(), e.getContactRoleCode(), personName);
    }
    private CaseInsuranceResponse toCaseInsuranceResponse(CaseInsuranceEntity e) { return toCaseInsuranceResponse(e, true); }
    private CaseInsuranceResponse toCaseInsuranceResponse(CaseInsuranceEntity e, boolean includeLegacyCleasThirdParty) {
        Long processorPersonId = resolvePersonIdFromCasePerson(e.getProcessorCasePersonId());
        Long inspectorPersonId = resolvePersonIdFromCasePerson(e.getInspectorCasePersonId());
        return new CaseInsuranceResponse(e.getId(), e.getCaseId(), e.getInsuranceCompanyId(), e.getPolicyNumber(), e.getCertificateNumber(), e.getCoverageDetail(), includeLegacyCleasThirdParty ? e.getThirdPartyCompanyId() : null, includeLegacyCleasThirdParty ? e.getCleasNumber() : null, e.getClaimNumber(), e.getProcessorCasePersonId(), e.getInspectorCasePersonId(), processorPersonId, inspectorPersonId);
    }

    private Long resolvePersonIdFromCasePerson(Long casePersonId) {
        if (casePersonId == null) return null;
        return casePersonRepository.findById(casePersonId).map(CasePersonEntity::getPersonId).orElse(null);
    }
    private InsuranceProcessingResponse toInsuranceProcessingResponse(InsuranceProcessingEntity e) {
        var facts = todoRiesgoStateFactsRepository.findById(e.getCaseId()).orElse(null);
        ProcessingDerivatives derivatives = "CLEAS".equals(caseTypeCode(requireCase(e.getCaseId()))) ? cleasProcessingDerivatives(e) : processingDerivatives(e.getCaseId(), e.getAgreedAmount());
        return new InsuranceProcessingResponse(e.getId(), e.getCaseId(), e.getPresentedAt(), e.getInspectionForwardedAt(), e.getModalityCode(), e.getOpinionCode(), e.getQuotationStatusCode(), e.getQuotationDate(), e.getAgreedAmount(), facts == null ? null : facts.getAgreementDate(), facts == null ? null : facts.getPassedToPaymentsDate(), derivatives.minimumCloseAmount(), derivatives.includesParts(), derivatives.includesParts() ? e.getPartsAuthorizationCode() : null, e.getPartsSupplierText(), e.getProviderId(), derivatives.amountToBillCompany(), e.getFinalAmountForWorkshop(), e.getNoRepair(), e.getAdminOverrideAppointment(), e.getPassedToPaymentsAt(), e.getEstimatedPaymentDate(), paymentStatusCode(e.getCaseId(), derivatives.amountToBillCompany()), e.getInspectionDate(), e.getVersion(), belowMinimumAgreementApprovalRepository.findByCaseId(e.getCaseId()).map(this::toBelowMinimumApprovalResponse).orElse(null));
    }
    private InsuranceProcessingResponse toInsuranceProcessingProjection(Long caseId) {
        ProcessingDerivatives derivatives = "CLEAS".equals(caseTypeCode(requireCase(caseId))) ? new ProcessingDerivatives(null, null, null) : processingDerivatives(caseId, null);
        return new InsuranceProcessingResponse(null, caseId, null, null, null, null, null, null, null, null, null, derivatives.minimumCloseAmount(), derivatives.includesParts(), null, null, null, derivatives.amountToBillCompany(), null, null, null, null, null, paymentStatusCode(caseId, derivatives.amountToBillCompany()), null, 0L, null);
    }
    private String paymentStatusCode(Long caseId, BigDecimal amountToBillCompany) {
        if (amountToBillCompany == null || amountToBillCompany.signum() <= 0) return "NO_APLICA";
        BigDecimal paid = financialMovementRepository.findByCaseId(caseId, Sort.unsorted()).stream()
                .filter(movement -> "ASEGURADORA".equals(movement.getFlowOriginCode()))
                .map(movement -> {
                    BigDecimal amount = movement.getGrossAmount() == null ? BigDecimal.ZERO : movement.getGrossAmount();
                    return "INGRESO".equals(movement.getMovementTypeCode()) || ("AJUSTE".equals(movement.getMovementTypeCode()) && amount.signum() >= 0) ? amount : amount.negate();
                })
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return paid.compareTo(amountToBillCompany) >= 0 ? "COBRADO" : "PENDIENTE";
    }
    private BelowMinimumAgreementApprovalResponse toBelowMinimumApprovalResponse(BelowMinimumAgreementApprovalEntity e) { return new BelowMinimumAgreementApprovalResponse(e.getStatus(), e.getProposedAmount(), e.getExpectedMinimumAmount(), e.getRequestedByUserId(), e.getReason(), e.getRequestedAt(), e.getDecidedAt(), e.getApprovedByAdminId(), accessControlService.hasGlobalScope(currentUserService.requireCurrentUser())); }
    private boolean hasPendingBelowMinimumApproval(Long caseId, BigDecimal agreedAmount, BigDecimal minimumCloseAmount, BelowMinimumAgreementApprovalEntity newApproval) {
        BelowMinimumAgreementApprovalEntity approval = newApproval != null ? newApproval : belowMinimumAgreementApprovalRepository.findByCaseId(caseId).orElse(null);
        return approval != null && "PENDIENTE".equals(approval.getStatus()) && agreedAmount != null && minimumCloseAmount != null && agreedAmount.compareTo(minimumCloseAmount) < 0;
    }
    private boolean sameAmount(BigDecimal left, BigDecimal right) { return left != null && right != null && left.compareTo(right) == 0; }
    private CaseFranchiseResponse toCaseFranchiseResponse(CaseFranchiseEntity e) { return new CaseFranchiseResponse(e.getId(), e.getCaseId(), e.getFranchiseStatusCode(), e.getFranchiseAmount(), e.getRecoveryTypeCode(), e.getRelatedCaseId(), e.getFranchiseOpinionCode(), e.getExceedsFranchise(), e.getRecoveryAmount(), e.getNotes()); }
    private CaseCleasResponse toCaseCleasResponse(CaseCleasEntity e) { return new CaseCleasResponse(e.getId(), e.getCaseId(), e.getScopeCode(), e.getOpinionCode(), e.getFranchiseAmount(), e.getCustomerChargeAmount(), e.getCustomerPaymentStatusCode(), e.getCustomerPaymentDate(), e.getCompanyFranchisePaymentAmount(), e.getCompanyFranchisePaymentStatusCode(), e.getCompanyFranchisePaymentDate()); }
    private CaseThirdPartyResponse toCaseThirdPartyResponse(CaseThirdPartyEntity e, CaseEntity caseEntity) {
        boolean workshopClaim = insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity));
        boolean documentationAccepted = workshopClaim
                ? documentationWorkflowStateService.isComplete(caseEntity)
                : "ACEPTADA".equals(normalizeCode(e.getDocumentationStatusCode())) || Boolean.TRUE.equals(e.getDocumentationAccepted());
        String documentationStatusCode = workshopClaim
                ? (documentationAccepted ? "ACEPTADA" : "PENDIENTE")
                : e.getDocumentationStatusCode();
        return new CaseThirdPartyResponse(e.getId(), e.getCaseId(), e.getThirdPartyCompanyId(), e.getClaimReference(), e.getThirdPartyClaimNumber(), documentationStatusCode, documentationAccepted, e.getPartsProvisionModeCode(), e.getMinimumLaborAmount(), e.getMinimumPartsAmount(), e.getBestQuotationSubtotal(), e.getFinalPartsTotal(), e.getAmountToBillCompany(), e.getFinalAmountForWorkshop());
    }
    private CaseThirdPartyWorkshopResponse toCaseThirdPartyWorkshopResponse(CaseThirdPartyEntity e) {
        Long driverPersonId = resolvePersonIdFromCasePerson(e.getDriverCasePersonId());
        return new CaseThirdPartyWorkshopResponse(e.getCaseId(), e.getThirdPartyCompanyId(), e.getClaimReference(), e.getThirdPartyClaimNumber(), e.getThirdPartyVehicleId(), e.getDriverCasePersonId(), driverPersonId,
                toWorkshopContactResponse(e.getProcessorCasePersonId(), e.getProcessorNameSnapshot(), e.getProcessorEmailSnapshot(), e.getProcessorPhoneSnapshot()),
                toWorkshopContactResponse(e.getInspectorCasePersonId(), e.getInspectorNameSnapshot(), e.getInspectorEmailSnapshot(), e.getInspectorPhoneSnapshot()));
    }
    private CaseThirdPartyWorkshopContactResponse toWorkshopContactResponse(Long casePersonId, String name, String email, String phone) {
        if (casePersonId == null && name == null && email == null && phone == null) return null;
        return new CaseThirdPartyWorkshopContactResponse(casePersonId, resolvePersonIdFromCasePerson(casePersonId), name, email, phone);
    }
    private LawyerThirdPartyIncidentResponse toLawyerThirdPartyIncidentResponse(LawyerThirdPartyIncidentEntity e) { return new LawyerThirdPartyIncidentResponse(e.getThirdPartyPlate(), e.getThirdPartyMake(), e.getThirdPartyModel(), e.getDriverName(), e.getDriverDni(), e.getDriverAddress(), e.getDriverIsOwner(), e.getOwnerName(), e.getOwnerDni(), e.getOwnerAddress(), e.getOwnershipPercentage()); }
    private CaseLegalResponse toCaseLegalResponse(CaseLegalEntity e) { return new CaseLegalResponse(e.getId(), e.getCaseId(), e.getProcessorCode(), e.getClaimantCode(), e.getInstanceCode(), e.getEntryDate(), e.getCuij(), e.getCourt(), e.getCaseNumber(), e.getCounterpartLawyer(), e.getCounterpartPhone(), e.getCounterpartEmail(), e.getRepairsVehicle(), e.getClosedByCode(), e.getLegalCloseDate(), e.getTotalProceedsAmount(), e.getObservations(), e.getClosingNotes()); }
    private LegalNewsResponse toLegalNewsResponse(LegalNewsEntity e) { return new LegalNewsResponse(e.getId(), e.getCaseLegalId(), e.getNewsDate(), e.getDetail(), e.getNotifyCustomer(), e.getNotifiedAt()); }
    private LegalExpenseResponse toLegalExpenseResponse(LegalExpenseEntity e) { return new LegalExpenseResponse(e.getId(), e.getCaseLegalId(), e.getConcept(), e.getAmount(), e.getExpenseDate(), e.getPaidByCode(), e.getFinancialMovementId(), e.getSumsToWorkshop(), e.getActive()); }
    private void validateCaseLegalRequest(CaseLegalUpsertRequest request) {
        if (request.processorCode() != null && !legalProcessorRepository.existsByCodeAndActiveTrue(normalizeCode(request.processorCode()))) throw new ConflictException("processorCode no permitido: " + request.processorCode());
        if (request.claimantCode() != null && !legalClaimantRepository.existsByCodeAndActiveTrue(normalizeCode(request.claimantCode()))) throw new ConflictException("claimantCode no permitido: " + request.claimantCode());
        if (request.instanceCode() != null && !legalInstanceRepository.existsByCodeAndActiveTrue(normalizeCode(request.instanceCode()))) throw new ConflictException("instanceCode no permitido: " + request.instanceCode());
        String closureCode = normalizedOptionalCode(request.closedByCode());
        if (closureCode != null && !Set.of("PENDIENTE", "CONCILIACION", "SENTENCIA", "DESISTIMIENTO").contains(closureCode)) throw new ConflictException("closedByCode no permitido: " + request.closedByCode());
        if (closureCode != null && !legalClosureReasonRepository.existsByCodeAndActiveTrue(closureCode)) throw new ConflictException("closedByCode no permitido: " + request.closedByCode());
        if (closureCode != null && !"PENDIENTE".equals(closureCode) && (request.legalCloseDate() == null || request.totalProceedsAmount() == null)) throw new ConflictException("Fecha e importe total son obligatorios para un cierre definitivo");
        if (request.totalProceedsAmount() != null && request.totalProceedsAmount().signum() < 0) throw new ConflictException("El importe total no puede ser negativo");
        if ("JUDICIAL".equals(normalizeCode(request.instanceCode()))) {
            if (request.entryDate() == null) throw new ConflictException("entryDate es obligatorio para la instancia JUDICIAL");
            if (blankToNull(request.cuij()) == null) throw new ConflictException("cuij es obligatorio para la instancia JUDICIAL");
            if (blankToNull(request.court()) == null) throw new ConflictException("court es obligatorio para la instancia JUDICIAL");
            if (blankToNull(request.caseNumber()) == null) throw new ConflictException("caseNumber es obligatorio para la instancia JUDICIAL");
        }
    }
    private void validateLegalExpense(CaseEntity caseEntity, String concept, BigDecimal amount, LocalDate expenseDate, String paidByCode) {
        if (blankToNull(concept) == null || amount == null || amount.signum() <= 0 || expenseDate == null) throw new ConflictException("Concepto, monto mayor a cero y fecha válida son obligatorios");
        String payer = normalizedOptionalCode(paidByCode);
        if (insuranceRepairCasePolicy.isThirdPartyLawyerClaim(caseTypeCode(caseEntity)) && !Set.of("CLIENTE", "ABOGADO").contains(payer)) throw new ConflictException("paidByCode debe ser CLIENTE o ABOGADO");
        if (!legalExpensePayerRepository.existsByCodeAndActiveTrue(payer)) throw new ConflictException("paidByCode no permitido: " + paidByCode);
    }

    private void validateLegalNews(LocalDate newsDate, String detail) {
        if (newsDate == null || blankToNull(detail) == null) throw new ConflictException("Fecha de novedad y actualización son obligatorias");
    }
    private String normalizeCode(String value) { return value == null || value.isBlank() ? null : value.trim().toUpperCase(); }
    private boolean isBlank(String value) { return value == null || value.isBlank(); }
    private String normalizedOptionalCode(String value) { return value == null || value.isBlank() ? null : normalizeCode(value); }
    private String blankToNull(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private BigDecimal scale(BigDecimal value) { return value == null ? null : value.setScale(2, RoundingMode.HALF_UP); }

    private void applyPatch(InsuranceProcessingEntity entity, InsuranceProcessingPatchRequest request, boolean cleas) {
        if (request.has("presentedAt")) entity.setPresentedAt(dateValue(request.presentedAt(), "presentedAt"));
        if (request.has("inspectionForwardedAt")) entity.setInspectionForwardedAt(dateValue(request.inspectionForwardedAt(), "inspectionForwardedAt"));
        if (request.has("inspectionDate")) entity.setInspectionDate(dateValue(request.inspectionDate(), "inspectionDate"));
        if (request.has("modalityCode")) entity.setModalityCode(codeValue(request.modalityCode(), "modalityCode", modalityRepository::existsByCodeAndActiveTrue));
        if (request.has("opinionCode")) entity.setOpinionCode(codeValue(request.opinionCode(), "opinionCode", opinionRepository::existsByCodeAndActiveTrue));
        if (request.has("quotationStatusCode")) entity.setQuotationStatusCode(codeValue(request.quotationStatusCode(), "quotationStatusCode", quotationStatusRepository::existsByCodeAndActiveTrue));
        if (request.has("quotationDate")) entity.setQuotationDate(dateValue(request.quotationDate(), "quotationDate"));
        if (request.has("agreedAmount")) entity.setAgreedAmount(decimalValue(request.agreedAmount(), "agreedAmount"));
        if (cleas && request.has("minimumCloseAmount")) entity.setMinimumCloseAmount(nonNegativeDecimalValue(request.minimumCloseAmount(), "minimumCloseAmount"));
        if (cleas && request.has("includesParts")) entity.setIncludesParts(booleanValue(request.includesParts(), "includesParts"));
        if (request.has("partsAuthorizationCode")) entity.setPartsAuthorizationCode(partsAuthorizationCodeValue(request.partsAuthorizationCode()));
        if (request.has("partsSupplierText")) entity.setPartsSupplierText(textValue(request.partsSupplierText()));
        if (request.has("providerId")) applyProvider(entity, longValue(request.providerId(), "providerId"));
        if (request.has("finalAmountForWorkshop")) entity.setFinalAmountForWorkshop(decimalValue(request.finalAmountForWorkshop(), "finalAmountForWorkshop"));
        if (request.has("passedToPaymentsAt")) entity.setPassedToPaymentsAt(dateValue(request.passedToPaymentsAt(), "passedToPaymentsAt"));
        if (request.has("estimatedPaymentDate")) entity.setEstimatedPaymentDate(dateValue(request.estimatedPaymentDate(), "estimatedPaymentDate"));
    }

    private boolean hasOperationalPatch(InsuranceProcessingPatchRequest request, boolean cleas, boolean lawyerThirdPartyClaim) {
        boolean coreFields = request.has("inspectionForwardedAt") || request.has("inspectionDate") || request.has("modalityCode")
                || (!lawyerThirdPartyClaim && request.has("opinionCode"))
                || request.has("quotationStatusCode") || request.has("quotationDate") || request.has("agreedAmount") || request.has("partsAuthorizationCode") || request.has("partsSupplierText")
                || request.has("providerId") || request.has("finalAmountForWorkshop") || request.has("passedToPaymentsAt") || request.has("estimatedPaymentDate");
        // El minimo de cierre manual y el flag de repuestos solo son operativos en CLEAS;
        // para el resto de los tramites el backend los deriva del presupuesto.
        return coreFields || (cleas && (request.has("minimumCloseAmount") || request.has("includesParts")));
    }

    private ProcessingDerivatives processingDerivatives(Long caseId, BigDecimal agreedAmount) {
        BudgetEntity budget = budgetRepository.findByCaseId(caseId).orElse(null);
        List<BudgetItemEntity> items = budget == null ? List.of() : budgetItemRepository.findByBudgetIdOrderByVisualOrderAsc(budget.getId());
        Set<Long> replacementItemIds = items.stream()
                .filter(this::isReplacementBudgetItem)
                .map(BudgetItemEntity::getId)
                .collect(Collectors.toSet());
        boolean includesParts = casePartsInclusionPolicy.includesParts(caseId);
        CaseFranchiseEntity franchise = caseFranchiseRepository.findByCaseId(caseId).orElse(null);
        BigDecimal amountToBill = null;
        if (agreedAmount != null) {
            amountToBill = franchise != null && "PROPIA_CIA".equals(normalizeCode(franchise.getRecoveryTypeCode()))
                    ? agreedAmount
                    : agreedAmount.subtract(franchise == null || franchise.getFranchiseAmount() == null ? BigDecimal.ZERO : scale(franchise.getFranchiseAmount())).max(BigDecimal.ZERO);
        }
        CaseEntity caseEntity = requireCase(caseId);
        CaseThirdPartyEntity thirdParty = caseThirdPartyRepository.findByCaseId(caseId).orElse(null);
        if (insuranceRepairCasePolicy.isThirdPartyWorkshopClaim(caseTypeCode(caseEntity)) && thirdParty != null) {
            BigDecimal laborMinimum = items.stream().filter(item -> Boolean.TRUE.equals(item.getActive()))
                    .map(item -> scale(item.getLaborAmount()) == null ? BigDecimal.ZERO : scale(item.getLaborAmount()))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal partsMinimum = thirdParty != null && "TALLER".equals(normalizeCode(thirdParty.getPartsProvisionModeCode()))
                    ? bestQuotedReplacementParts(caseId, replacementItemIds)
                    : BigDecimal.ZERO;
            return new ProcessingDerivatives(scale(laborMinimum.add(partsMinimum)), includesParts, agreedAmount);
        }
        return new ProcessingDerivatives(budget == null ? null : scale(budget.getMinimumCloseAmount()), includesParts, amountToBill);
    }

    private BigDecimal bestQuotedReplacementParts(Long caseId, Set<Long> replacementItemIds) {
        List<CasePartEntity> parts = casePartRepository.findByCaseIdOrderByIdAsc(caseId).stream()
                .filter(part -> replacementItemIds.contains(part.getBudgetItemId()))
                .filter(part -> !Boolean.TRUE.equals(part.getNonCanonical()) && !Boolean.TRUE.equals(part.getAccessory()))
                .toList();
        Map<Long, List<PartSupplierQuoteEntity>> quotesByPart = partSupplierQuoteRepository.findByPartIdIn(parts.stream().map(CasePartEntity::getId).toList()).stream()
                .collect(Collectors.groupingBy(PartSupplierQuoteEntity::getPartId));
        return parts.stream().map(part -> quotesByPart.getOrDefault(part.getId(), List.of()).stream()
                        .map(PartSupplierQuoteEntity::getAmount).filter(amount -> amount != null && amount.signum() >= 0)
                        .min(BigDecimal::compareTo).orElse(BigDecimal.ZERO))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private ProcessingDerivatives cleasProcessingDerivatives(InsuranceProcessingEntity entity) {
        return new ProcessingDerivatives(scale(entity.getMinimumCloseAmount()), Boolean.TRUE.equals(entity.getIncludesParts()), entity.getAgreedAmount());
    }

    private void applyProvider(InsuranceProcessingEntity entity, Long providerId) {
        if (providerId == null) { entity.setProviderId(null); return; }
        var provider = providerRepository.findById(providerId).orElseThrow(() -> new ResourceNotFoundException("No existe el proveedor " + providerId));
        if (!Boolean.TRUE.equals(provider.getActive())) throw new ConflictException("El proveedor esta inactivo: " + providerId);
        entity.setProviderId(provider.getId());
        entity.setPartsSupplierText(provider.getName());
    }

    private LocalDate dateValue(JsonNode node, String field) { return node.isNull() ? null : LocalDate.parse(node.asText()); }
    private BigDecimal decimalValue(JsonNode node, String field) { if (node.isNull()) return null; if (!node.isNumber()) throw new ConflictException(field + " debe ser numerico"); return scale(node.decimalValue()); }
    private BigDecimal nonNegativeDecimalValue(JsonNode node, String field) { BigDecimal value = decimalValue(node, field); if (value != null && value.signum() < 0) throw new ConflictException(field + " no puede ser negativo"); return value; }
    private Boolean booleanValue(JsonNode node, String field) { if (node.isNull()) return false; if (!node.isBoolean()) throw new ConflictException(field + " debe ser booleano"); return node.booleanValue(); }
    private Long longValue(JsonNode node, String field) { if (node.isNull()) return null; if (!node.canConvertToLong()) throw new ConflictException(field + " debe ser un identificador valido"); return node.longValue(); }
    private String textValue(JsonNode node) { return node.isNull() ? null : blankToNull(node.asText()); }
    private String codeValue(JsonNode node, String field, java.util.function.Predicate<String> exists) { if (node.isNull()) return null; String code = normalizeCode(node.asText()); if (!exists.test(code)) throw new ConflictException(field + " no permitido: " + node.asText()); return code; }
    private String partsAuthorizationCodeValue(JsonNode node) {
        if (node.isNull()) return null;
        String code = normalizeCode(node.asText());
        if ("PENDIENTE".equals(code)) return null;
        if (!Set.of("TOTAL", "PARCIAL", "RECHAZADO").contains(code) || !partsAuthorizationRepository.existsByCodeAndActiveTrue(code)) {
            throw new ConflictException("partsAuthorizationCode no permitido: " + node.asText());
        }
        return code;
    }
    private record ProcessingDerivatives(BigDecimal minimumCloseAmount, Boolean includesParts, BigDecimal amountToBillCompany) {}
}
