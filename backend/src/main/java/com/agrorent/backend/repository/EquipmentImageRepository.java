package com.agrorent.backend.repository;

import com.agrorent.backend.model.EquipmentImage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public interface EquipmentImageRepository extends JpaRepository<EquipmentImage, Long> {

    List<EquipmentImage> findByEquipmentIdOrderByDisplayOrderAscIdAsc(Long equipmentId);

    @Query("SELECT i FROM EquipmentImage i WHERE i.equipment.id IN :equipmentIds " +
           "ORDER BY i.equipment.id ASC, i.displayOrder ASC, i.id ASC")
    List<EquipmentImage> findByEquipmentIdInOrdered(@Param("equipmentIds") Collection<Long> equipmentIds);

    long countByEquipmentId(Long equipmentId);
}
