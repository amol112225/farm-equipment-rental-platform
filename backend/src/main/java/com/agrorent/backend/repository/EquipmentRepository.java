package com.agrorent.backend.repository;

import com.agrorent.backend.dto.EquipmentBasicInfo;
import com.agrorent.backend.dto.EquipmentSummaryRow;
import com.agrorent.backend.model.Equipment;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA Repository for Equipment entity operations.
 */
@Repository
public interface EquipmentRepository extends JpaRepository<Equipment, Long> {

    @Query("SELECT e FROM Equipment e JOIN FETCH e.owner WHERE e.owner.id = :ownerId")
    List<Equipment> findByOwnerId(@Param("ownerId") Long ownerId);

    @Query("SELECT e FROM Equipment e JOIN FETCH e.owner WHERE LOWER(e.owner.email) = LOWER(:ownerEmail)")
    List<Equipment> findByOwnerEmail(@Param("ownerEmail") String ownerEmail);

    @Query("SELECT new com.agrorent.backend.dto.EquipmentSummaryRow(" +
           "e.id, e.name, e.category, e.description, e.price, e.priceUnit, e.bookingType, " +
           "e.location, e.imageUrl, e.isAvailable, o.id, o.fullName, e.createdAt, e.updatedAt) " +
           "FROM Equipment e JOIN e.owner o " +
           "WHERE LOWER(o.email) = LOWER(:ownerEmail)")
    List<EquipmentSummaryRow> findByOwnerEmailProjected(@Param("ownerEmail") String ownerEmail);

    @Query("SELECT e FROM Equipment e JOIN FETCH e.owner WHERE e.id = :id")
    Optional<Equipment> findByIdWithOwner(@Param("id") Long id);

    @Query("SELECT new com.agrorent.backend.dto.EquipmentSummaryRow(" +
           "e.id, e.name, e.category, e.description, e.price, e.priceUnit, e.bookingType, " +
           "e.location, e.imageUrl, e.isAvailable, o.id, o.fullName, e.createdAt, e.updatedAt) " +
           "FROM Equipment e JOIN e.owner o WHERE e.id = :id")
    Optional<EquipmentSummaryRow> findByIdProjected(@Param("id") Long id);

    @Query("SELECT new com.agrorent.backend.dto.EquipmentBasicInfo(e.id, e.name, o.id, o.fullName) " +
           "FROM Equipment e JOIN e.owner o WHERE e.id = :id")
    Optional<EquipmentBasicInfo> findBasicInfoById(@Param("id") Long id);

    @Query("SELECT e FROM Equipment e JOIN FETCH e.owner WHERE e.isAvailable = true " +
           "AND (:category IS NULL OR :category = '' OR LOWER(e.category) = LOWER(:category)) " +
           "AND (:location IS NULL OR :location = '' OR LOWER(e.location) LIKE LOWER(CONCAT('%', :location, '%'))) " +
           "AND (:keyword IS NULL OR :keyword = '' OR (LOWER(e.name) LIKE LOWER(CONCAT('%', :keyword, '%')) OR LOWER(e.description) LIKE LOWER(CONCAT('%', :keyword, '%'))))")
    List<Equipment> searchPublicEquipment(@Param("keyword") String keyword,
                                          @Param("category") String category,
                                          @Param("location") String location);

    @Query("SELECT new com.agrorent.backend.dto.EquipmentSummaryRow(" +
           "e.id, e.name, e.category, e.description, e.price, e.priceUnit, e.bookingType, " +
           "e.location, e.imageUrl, e.isAvailable, o.id, o.fullName, e.createdAt, e.updatedAt) " +
           "FROM Equipment e JOIN e.owner o WHERE e.isAvailable = true " +
           "AND (:category IS NULL OR :category = '' OR LOWER(e.category) = LOWER(:category)) " +
           "AND (:location IS NULL OR :location = '' OR LOWER(e.location) LIKE LOWER(CONCAT('%', :location, '%'))) " +
           "AND (:keyword IS NULL OR :keyword = '' OR (LOWER(e.name) LIKE LOWER(CONCAT('%', :keyword, '%')) OR LOWER(e.description) LIKE LOWER(CONCAT('%', :keyword, '%'))))")
    List<EquipmentSummaryRow> searchPublicEquipmentProjected(@Param("keyword") String keyword,
                                                             @Param("category") String category,
                                                             @Param("location") String location);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM Equipment e WHERE e.id = :id")
    Optional<Equipment> findByIdWithPessimisticLock(@Param("id") Long id);
}
